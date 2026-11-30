"""Private GPU sampler process. CPU-generated lattice preserves the recovered noise.

This binary pipe is independent of the editor's bounded JSON service protocol.
No files, network access, fitting changes, or video encoding happen here.
"""
import json
import struct
import sys
from multiprocessing.shared_memory import SharedMemory

VERTEX = '''#version 330
void main() {
    vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
    gl_Position=vec4(p*2.0-1.0,0.0,1.0);
}'''
FRAGMENT = '''#version 330
uniform sampler2D sourceImage;
uniform sampler2D displacement;
uniform int stepSize;
uniform float amount;
out vec4 color;
vec2 mirrorUV(vec2 uv) {
    vec2 f=fract(uv);
    return mix(f,1.0-f,step(vec2(.5),fract(uv*.5)));
}
vec3 pixel(ivec2 p,ivec2 size) {
    return floor(texelFetch(sourceImage,clamp(p,ivec2(0),size-1),0).rgb*255.0+.5);
}
void main() {
    ivec2 size=textureSize(sourceImage,0),xy=ivec2(gl_FragCoord.xy);
    ivec2 gridSize=textureSize(displacement,0),cell=xy/stepSize;
    ivec2 right=min(cell+ivec2(1,0),gridSize-1);
    ivec2 bottom=min(cell+ivec2(0,1),gridSize-1);
    ivec2 diagonal=min(cell+ivec2(1,1),gridSize-1);
    vec2 f=vec2(xy%stepSize)/float(stepSize);
    vec2 a=texelFetch(displacement,cell,0).rg;
    vec2 b=texelFetch(displacement,right,0).rg;
    vec2 c=texelFetch(displacement,bottom,0).rg;
    vec2 d=texelFetch(displacement,diagonal,0).rg;
    vec2 delta=(a*(1.0-f.x)+b*f.x)*(1.0-f.y)+(c*(1.0-f.x)+d*f.x)*f.y;
    vec2 uv=mirrorUV((vec2(xy)+.5)/vec2(size)+delta*amount);
    vec2 samplePosition=uv*vec2(size)-.5;
    ivec2 base=ivec2(floor(samplePosition));vec2 t=fract(samplePosition);
    float wa=(1.0-t.x)*(1.0-t.y),wb=t.x*(1.0-t.y),wc=(1.0-t.x)*t.y,wd=t.x*t.y;
    vec3 rgb=pixel(base,size)*wa+pixel(base+ivec2(1,0),size)*wb
            +pixel(base+ivec2(0,1),size)*wc+pixel(base+ivec2(1,1),size)*wd;
    color=vec4(floor(rgb+.5)/255.0,1.0);
}'''


class GpuSampler:
    def __init__(self):
        import moderngl
        self.gl = moderngl
        self.context = moderngl.create_context(standalone=True, require=330)
        renderer = self.context.info.get('GL_RENDERER', '')
        if any(word in renderer.lower() for word in ('llvmpipe', 'softpipe', 'software', 'gdi generic')):
            self.context.release()
            raise RuntimeError('A hardware OpenGL renderer is required.')
        self.program = self.context.program(vertex_shader=VERTEX, fragment_shader=FRAGMENT)
        self.program['sourceImage'] = 0
        self.program['displacement'] = 1
        self.vao = self.context.vertex_array(self.program, [])
        self.source = self.target = self.framebuffer = self.grid = None
        self.size = self.grid_size = None

    def upload(self, width, height, raw):
        if width < 2 or height < 2 or width*height > 33554432 or len(raw) != width*height*3:
            raise ValueError('Invalid fitted image size.')
        if max(width, height) > self.context.info['GL_MAX_TEXTURE_SIZE']:
            raise ValueError('Image exceeds the GPU texture limit.')
        if self.size != (width, height):
            for resource in (self.framebuffer, self.target, self.source):
                if resource is not None:
                    resource.release()
            self.source = self.context.texture((width, height), 3, dtype='f1')
            self.target = self.context.texture((width, height), 4, dtype='f1')
            self.framebuffer = self.context.framebuffer(color_attachments=[self.target])
            self.size = (width, height)
        self.source.write(raw, alignment=1)

    def render(self, strength, payload, destination=None):
        import numpy as np
        if self.source is None or not 0 <= strength <= 100:
            raise ValueError('Upload an image and valid strength before rendering.')
        if len(payload) < 12:
            raise ValueError('Invalid displacement field.')
        step, columns, rows = struct.unpack('>iii', payload[:12])
        width, height = self.size
        if not 1 <= step <= 8 or columns != (width-1+step-1)//step+1 or rows != (height-1+step-1)//step+1:
            raise ValueError('Invalid displacement grid dimensions.')
        if len(payload) != 12+columns*rows*8:
            raise ValueError('Invalid displacement grid length.')
        values = np.frombuffer(payload, dtype='>f4', offset=12).astype('f4')
        if not np.isfinite(values).all():
            raise ValueError('Non-finite displacement grid.')
        if self.grid_size != (columns, rows):
            if self.grid is not None:
                self.grid.release()
            self.grid = self.context.texture((columns, rows), 2, dtype='f4')
            self.grid_size = (columns, rows)
        self.grid.write(values.tobytes(), alignment=1)
        self.source.use(0)
        self.grid.use(1)
        self.program['stepSize'] = step
        self.program['amount'] = strength/1000
        self.framebuffer.use()
        self.context.viewport = (0, 0, width, height)
        self.vao.render(mode=self.gl.TRIANGLES, vertices=3)
        if destination is not None:
            if len(destination) != width*height*3:
                raise ValueError('Invalid shared frame size.')
            self.framebuffer.read_into(destination, components=3, alignment=1)
            return b''
        return self.framebuffer.read(components=3, alignment=1)

    def close(self):
        for resource in (self.framebuffer, self.target, self.source, self.grid, self.vao, self.program):
            if resource is not None:
                resource.release()
        self.context.release()


def read_exact(source, size):
    data = source.read(size)
    if len(data) != size:
        raise EOFError('Incomplete GPU request.')
    return data


def main():
    source, output = sys.stdin.buffer, sys.stdout.buffer
    sampler = None
    shared = None
    shared_size = 0
    try:
        while True:
            line = source.readline(2049)
            if not line:
                return 0
            try:
                if len(line) > 2048 or not line.endswith(b'\n'):
                    raise ValueError('Invalid GPU command.')
                parts = line.decode('ascii').split()
                if sampler is None:
                    sampler = GpuSampler()
                if parts == ['I']:
                    result = json.dumps({key: sampler.context.info.get(key) for key in
                        ('GL_RENDERER', 'GL_VENDOR', 'GL_VERSION')}).encode('utf-8')
                elif len(parts) == 3 and parts[0] == 'B':
                    size = int(parts[2])
                    if not 12 <= size <= 33554432*3:
                        raise ValueError('Invalid shared frame size.')
                    replacement = SharedMemory(name=parts[1])
                    if replacement.size < size:
                        replacement.close()
                        raise ValueError('Shared frame allocation does not match.')
                    if shared is not None:
                        shared.close()
                    shared = replacement
                    shared_size = size
                    result = b''
                elif len(parts) == 4 and parts[0] == 'U':
                    width, height, size = map(int, parts[1:])
                    if not 2 <= width <= 32768 or not 2 <= height <= 32768 or width*height > 33554432 or size != width*height*3:
                        raise ValueError('Invalid image payload.')
                    sampler.upload(width, height, read_exact(source, size))
                    result = b''
                elif len(parts) == 3 and parts[0] == 'R':
                    strength, size = float(parts[1]), int(parts[2])
                    if not 12 <= size <= 33554432*8+12:
                        raise ValueError('Invalid grid payload.')
                    result = sampler.render(strength, read_exact(source, size), shared.buf[:shared_size] if shared is not None else None)
                else:
                    raise ValueError('Unknown GPU command.')
                output.write(struct.pack('>i', len(result)))
                output.write(result)
                output.flush()
            except Exception as error:
                message = str(error).encode('utf-8')[:8192]
                output.write(struct.pack('>i', -len(message)))
                output.write(message)
                output.flush()
                return 1  # Malformed binary payloads cannot leave the stream desynchronized.
    finally:
        if sampler is not None:
            sampler.close()
        if shared is not None:
            shared.close()


if __name__ == '__main__':
    raise SystemExit(main())
