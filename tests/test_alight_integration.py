import json
import math
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import time
import unittest
from PIL import Image, ImageDraw, ImageChops, ImageStat
from app.alight import EffectWorker, bundle_path
from app.image_video import image_video_settings
from app.models import Project, Panel
from app.renderer import render
from app.service.projects import ProjectSession, ProjectReadError
from app.service.protocol import handle_message


class AlightIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.root = Path(self.temp.name)
        self.source = self.root / 'card.png'
        image = Image.new('RGB', (180, 180), '#204860'); draw = ImageDraw.Draw(image)
        for x in range(0, 180, 12): draw.rectangle((x, 0, x+5, 180), fill='#ecbb61')
        image.save(self.source)
        self.settings = image_video_settings({'mode': 'images', 'duration': .5})
        self.model = Project(name='Recovered effect test', resolution=(180, 180), fps=12,
            background_music_enabled=False, panels=[Panel(str(self.source), str(self.source)), Panel(str(self.source), str(self.source))],
            render_settings={'image_video': self.settings})
        self.project = self.root / 'native.json'; self.project.write_text(json.dumps(self.model.to_dict()), encoding='utf-8')
        self.session = ProjectSession(); self.session.open(str(self.project))
        self.pid = self.session.store.project_id

    def tearDown(self): self.session.close(); self.temp.cleanup()

    def request(self, rid='frame', seconds=0, size=180, action='render', **kwargs):
        params = dict(projectId=self.pid, revision=0, requestId=rid, seconds=seconds, size=size, action=action)
        params.update(kwargs)
        return self.session.effect_preview.command(self.session, params)

    def ready(self, rid='frame', seconds=0, size=180):
        result = self.request(rid, seconds, size)
        deadline = time.monotonic()+15
        while result['state'] == 'pending':
            if time.monotonic()>deadline: self.fail('Preview frame timed out')
            time.sleep(.01); result = self.request(rid, seconds, size, 'status')
        self.assertEqual(result['state'], 'ready', result)
        return result

    def test_authoritative_frames_scrub_boundary_loop_and_cache_bounds(self):
        with EffectWorker() as export_source:
            for i, seconds in enumerate((0, .49, .5, .75, 0, .25)):
                result = self.ready(str(i), seconds)
                self.assertEqual(result['panel'], 0 if seconds<.5 else 1)
                self.assertEqual(result['sampleTime'], math.floor(seconds*12)/12)
                raw = export_source.frame(self.source, 180, 180, result['sampleTime'], self.settings)
                with Image.open(result['framePath']) as preview: self.assertEqual(preview.tobytes(), raw)
                self.assertLess(len(json.dumps(result)), 2048)
        self.assertLessEqual(len(self.session.effect_preview.files), 4)
        self.assertLessEqual(len(list(Path(result['framePath']).parent.glob('*.png'))), 4)
        self.assertEqual(self.project.read_text(encoding='utf-8'), json.dumps(self.model.to_dict()))

    def test_off_zero_strength_parameters_and_persistent_worker(self):
        with EffectWorker() as worker:
            off = worker.frame(self.source, 180, 180, 0, {**self.settings, 'turbulence': False})
            pid = worker.process.pid
            zero = worker.frame(self.source, 180, 180, 0, {**self.settings, 'strength': 0})
            self.assertEqual(off, zero)
            with Image.open(self.source) as source: self.assertEqual(off, source.tobytes())
            on = worker.frame(self.source, 180, 180, 1, self.settings)
            self.assertNotEqual(on, off)
            speed = worker.frame(self.source, 180, 180, 2, {**self.settings, 'speed': .1})
            self.assertEqual(on, speed)  # evolution = time * speed
            stronger = worker.frame(self.source, 180, 180, 1, {**self.settings, 'strength': 96})
            self.assertNotEqual(on, stronger)
            self.assertEqual(worker.process.pid, pid)

    def test_optimized_full_resolution_field_stays_close_to_reference(self):
        # Exercise interpolated field cells, including a partial cell at the edge,
        # at maximum strength and a late timeline position. Small preview fixtures
        # alone use a one-pixel grid and cannot catch interpolation regressions.
        with EffectWorker() as reference, EffectWorker() as optimized:
            bundle = bundle_path()
            reference.process = subprocess.Popen([
                str(bundle / 'runtime/bin/java.exe'), '-Djava.awt.headless=true',
                '-Dmanhwa.effects.reference=true', '-Xmx512m', '-cp',
                str(bundle / 'manhwa-effects.jar'), 'com.manhwa.EffectWorker'],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                creationflags=subprocess.CREATE_NO_WINDOW)
            for size, seconds in (((1080, 1350), .25), ((1080, 1920), 27.99)):
                settings = {**self.settings, 'strength': 100, 'speed': 3}
                expected = Image.frombytes('RGB', size, reference.frame(self.source, *size, seconds, settings))
                actual = Image.frombytes('RGB', size, optimized.frame(self.source, *size, seconds, settings))
                error = sum(ImageStat.Stat(ImageChops.difference(actual, expected)).mean) / 3
                self.assertLess(error, .2, f'{size} at {seconds}: {error}')

    def test_cancellation_obsolete_identity_revision_and_switch_cleanup(self):
        self.request('old', size=720)
        newest = self.ready('new', .5)
        with self.assertRaises(ProjectReadError): self.request('old', size=720, action='status')
        directory = Path(newest['framePath']).parent
        worker = self.session.effect_preview.worker.process
        with self.assertRaises(ProjectReadError): self.request(revision=99)
        self.request('cancel', size=720)
        self.assertEqual(self.request('cancel', size=720, action='cancel')['state'], 'cancelled')
        self.session.open(str(self.project))
        self.assertFalse(directory.exists())
        if worker: self.assertIsNotNone(worker.poll())
        with self.assertRaises(ProjectReadError): self.request()

    def test_protocol_rejects_bad_parameters_and_no_image_payload(self):
        for changes in ({'size': True}, {'size': 1080}, {'seconds': -1}, {'seconds': float('nan')}, {'requestId': ''}, {'action': 'unknown'}):
            with self.subTest(changes=changes), self.assertRaises(ProjectReadError): self.request(**changes)
        params = dict(projectId=self.pid, revision=0, requestId='protocol', seconds=0, size=180, action='render')
        response = handle_message(json.dumps(dict(version=1, id='p', command='project.effect-frame', params=params)), self.session)
        self.assertTrue(response['ok'], response)
        self.assertLess(len(json.dumps(response)), 2048)

    def test_settings_revision_invalidates_prepared_model_and_old_frames(self):
        before=self.ready('before',.25)
        page=self.session.export_action(self.pid,0,'read',{})
        self.session.command(self.pid,0,'caption.settings',dict(settings=page['settings'],
            resolution=[180,180],fps=12,imageVideo={**self.settings,'turbulence':False,'strength':96,'speed':.8}))
        with self.assertRaises(ProjectReadError): self.request('before',.25,action='status')
        result=self.request('after',.25,revision=self.session.store.revision)
        deadline=time.monotonic()+10
        while result['state']=='pending':
            if time.monotonic()>deadline:self.fail('Revised effect frame timed out')
            time.sleep(.01);result=self.request('after',.25,action='status',revision=self.session.store.revision)
        self.assertEqual(result['state'],'ready',result)
        with Image.open(result['framePath']) as actual, Image.open(self.source) as expected:
            self.assertEqual(actual.tobytes(),expected.tobytes())
        self.assertFalse(Path(before['framePath']).exists())
        self.assertEqual(self.project.read_text(encoding='utf-8'),json.dumps(self.model.to_dict()))

    def test_webp_panel_switch_decodes_private_copies_and_keeps_originals(self):
        sources=[]
        for color in ('red','blue'):
            path=self.root/f'{color}.webp'; Image.new('RGB',(40,40),color).save(path,lossless=True)
            sources.append((path,path.read_bytes()))
        with EffectWorker() as worker:
            first=worker.frame(sources[0][0],180,180,0,self.settings)
            second=worker.frame(sources[1][0],180,180,0,self.settings)
            self.assertNotEqual(first,second)
            self.assertEqual(first,worker.frame(sources[0][0],180,180,0,self.settings))
            self.assertEqual(len(list(Path(worker.converted.name).glob('*.png'))),1)
        for path,original in sources: self.assertEqual(path.read_bytes(),original)

    @unittest.skipUnless(shutil.which('ffmpeg'), 'FFmpeg required')
    def test_cancel_real_effect_export_reaps_workers(self):
        from unittest.mock import patch
        workers=[]
        def create_worker():
            worker=EffectWorker(); workers.append(worker); return worker
        self.model.resolution=(1080,1080)
        self.model.render_settings['image_video']['duration']=10
        cancel=threading.Event(); timer=threading.Timer(.2,cancel.set)
        start=time.monotonic(); timer.start()
        try:
            with patch('app.renderer.EffectWorker',side_effect=create_worker):
                with self.assertRaisesRegex((RuntimeError, OSError), 'cancelled|pipe|closed'):
                    render(self.model,str(self.root/'cancel.mp4'),cancel=cancel)
        finally: timer.cancel()
        self.assertLess(time.monotonic()-start,4)
        self.assertTrue(workers)
        self.assertTrue(all(worker.process is None for worker in workers))
        self.assertFalse((self.root/'cancel.mp4').exists())

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'), 'FFmpeg required')
    def test_export_source_parity_and_selected_music_survives(self):
        import wave
        music = self.root/'music.wav'
        with wave.open(str(music), 'wb') as wav:
            wav.setparams((1,2,16000,16000,'NONE','not compressed')); wav.writeframes(b'\x00\x10'*16000)
        self.model.background_music_path = str(music); self.model.background_music_enabled = True
        output = self.root/'export.mp4'; render(self.model, str(output))
        streams = json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(output)]))['streams']
        self.assertTrue(any(s['codec_type']=='audio' for s in streams))
        video = next(s for s in streams if s['codec_type']=='video')
        self.assertEqual((video['width'],video['height']), (180,180))
        raw = subprocess.check_output(['ffmpeg','-v','error','-i',str(output),'-f','rawvideo','-pix_fmt','rgb24','-'])
        for index in (0, 5, 6, 9):
            preview = self.ready(f'export-{index}', index/12)
            actual = Image.frombytes('RGB',(180,180), raw[index*97200:(index+1)*97200])
            with Image.open(preview['framePath']) as expected:
                mae = sum(ImageStat.Stat(ImageChops.difference(actual, expected)).mean)/3
            # H.264 CRF18 / 4:2:0 loses color at the high-frequency stripe edges.
            self.assertLess(mae, 10, f'frame {index}: {mae}')


if __name__ == '__main__': unittest.main()

