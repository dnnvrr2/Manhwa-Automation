package com.alightcreative.engine.export;

import com.alightcreative.engine.model.scene.Scene;
import com.alightcreative.engine.model.scene.parser.SceneXmlParser;
import com.alightcreative.engine.render.ShapeRenderer;
import com.alightcreative.engine.render.LocalImageAssets;
import javax.imageio.ImageIO;
import java.nio.file.*;
import java.util.Locale;
import java.io.IOException;
import java.util.concurrent.TimeUnit;

/** Reference shape frames -> H.264 MP4 with a silent stereo AAC track through FFmpeg. */
public final class ReferenceVideoExporter {
    public int export(Scene scene, Path output, Path frames, String ffmpeg) throws Exception {
        return export(scene,output,frames,ffmpeg,null);
    }
    public int export(Scene scene, Path output, Path frames, String ffmpeg, Path assetFolder) throws Exception {
        ShapeRenderer renderer=new ShapeRenderer(assetFolder==null?null:new LocalImageAssets(assetFolder)); renderer.validate(scene);
        if (scene.getExportWidth()%2!=0 || scene.getExportHeight()%2!=0) throw new IllegalArgumentException("H.264 yuv420p requires even export dimensions");
        if (Files.exists(output) || Files.exists(frames)) throw new IOException("Choose new output and frame paths");
        int count=Math.toIntExact(((long)scene.getTotalTime()*scene.getFps()+999)/1000);
        Files.createDirectories(frames);
        for (int i=0;i<count;i++) ImageIO.write(renderer.render(scene,i),"png",frames.resolve(String.format(Locale.ROOT,"frame-%05d.png",i)).toFile());
        Path log=frames.resolve("ffmpeg.log");
        Process p=new ProcessBuilder(ffmpeg,"-hide_banner","-nostdin","-n","-framerate",String.valueOf(scene.getFps()),"-i",frames.resolve("frame-%05d.png").toString(),"-f","lavfi","-i","anullsrc=r=48000:cl=stereo","-map","0:v:0","-map","1:a:0","-frames:v",String.valueOf(count),"-t",String.format(Locale.ROOT,"%.9f",count/(double)scene.getFps()),"-c:v","libx264","-crf","18","-pix_fmt","yuv420p","-c:a","aac","-shortest","-movflags","+faststart",output.toString()).redirectErrorStream(true).redirectOutput(log.toFile()).start();
        if (!p.waitFor(60,TimeUnit.SECONDS)) { p.destroyForcibly(); throw new IOException("FFmpeg timed out; see "+log); }
        if (p.exitValue()!=0) throw new IOException("FFmpeg failed; see "+log);
        return count;
    }

    public static void main(String[] args) throws Exception {
        if (args.length<3 || args.length>5) throw new IllegalArgumentException("Usage: input.xml output.mp4 new-frame-directory [ffmpeg executable] [image asset folder]");
        Scene scene;
        try (var input=Files.newInputStream(Path.of(args[0]))) { scene=new SceneXmlParser().parse(input); }
        Path assetFolder=args.length==5?Path.of(args[4]):Path.of(args[0]).toAbsolutePath().getParent();
        int frames=new ReferenceVideoExporter().export(scene,Path.of(args[1]),Path.of(args[2]),args.length>=4?args[3]:"ffmpeg",assetFolder);
        System.out.println("Exported "+frames+" frames to "+args[1]);
    }
}
