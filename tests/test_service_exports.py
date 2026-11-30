from __future__ import annotations
import copy
import json
import os
import struct
import subprocess
import tempfile
import threading
import time
import unittest
from dataclasses import asdict
from pathlib import Path
from unittest.mock import patch
from PIL import Image

from app.models import CaptionSettings
from app.core import write_ass
from app.renderer import motion_filter
from app.service.projects import ProjectSession, ProjectReadError
from app.service.exports import caption_settings
from test_service_audio import audio_file


class ExportTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='manhwa-export-test-'); self.root = Path(self.tmp.name)
        for color in ('red','blue'): Image.new('RGB',(160,284),color).save(self.root / f'{color}.png')
        audio_file(self.root / 'voice.wav', (1000,2000,3000,4000))
        self.words = [{'text': w, 'start': i, 'end': i+1, 'confidence': .9} for i,w in enumerate(('one','two','three','four'))]
        self.filename = self.root / 'project.json'
        self.filename.write_text(json.dumps({'name':'Render','resolution':[160,284],'fps':24, 'voice_speed':1,'voice_pitch':0,
          'panels':[{'path':c+'.png','original_file':c+'.png','start_time':i*2,'end_time':(i+1)*2,'future':True} for i,c in enumerate(('red','blue'))],
          'audio_path':'voice.wav', 'script_text':'one two\nthree four','source_words':self.words,'words':self.words, 'future':{'keep':1},'background_music_enabled':False}), encoding='utf-8')
        self.session = ProjectSession(); self.session.open(str(self.filename)); self.id = self.session.summary['projectId']
        self.source = (self.root / 'voice.wav').read_bytes()
        self.cache = patch.dict(os.environ, {'MANHWA_RENDER_CACHE':str(self.root / 'cache')}); self.cache.start()

    def tearDown(self):
        self.session.close(); self.cache.stop(); self.tmp.cleanup()

    def act(self, action, **changes): return self.session.export_action(self.id, self.session.store.revision, action, changes)
    def apply(self, **style):
        # Pin this render fixture's original layout so pixel probes stay meaningful.
        settings = asdict(CaptionSettings(font='Arial', font_size=64, vertical_position=1450, grouping='auto')); settings.update(style)
        return self.session.command(self.id,self.session.store.revision,'caption.settings', {'settings':settings,'resolution':[160,284],'fps':24})
    def finished(self, job):
        until = time.monotonic()+60
        while job['state']=='rendering' and time.monotonic()<until:
            time.sleep(.05); job=self.act('status',jobId=job['jobId'])
        self.assertNotEqual(job['state'],'rendering'); return job
    def frame(self, filename, seconds):
        command=['ffmpeg','-hide_banner','-loglevel','error','-ss',str(seconds),'-i',str(filename),'-frames:v','1','-vf','scale=160:284','-f','rawvideo','-pix_fmt','rgb24','-']
        result=subprocess.run(command,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        return Image.frombytes('RGB',(160,284),result.stdout)

    def test_fill_behind_converts_completed_4_by_5_preserving_original_and_audio(self):
        self.session.store.data['resolution'] = [288, 360]
        self.session.sync(); self.apply()
        self.session.store.data['resolution'] = [288, 360]
        self.session.sync()
        original = self.root / 'original.mp4'
        job = self.finished(self.act('export', path=str(original)))
        self.assertEqual(job['state'], 'ready', job['message'])
        saved = original.read_bytes()
        with self.assertRaisesRegex(ProjectReadError, 'distinct'):
            self.act('fill-behind', jobId=job['jobId'], path=str(original))
        with self.assertRaises(ProjectReadError):
            self.act('fill-behind', jobId='old', path=str(self.root / 'bad.mp4'))
        converted = self.finished(self.act('fill-behind', jobId=job['jobId'], path=str(self.root / 'vertical.mp4')))
        self.assertEqual(converted['state'], 'ready', converted['message'])
        self.assertEqual(converted['resolution'], [288, 512])
        self.assertEqual(original.read_bytes(), saved)
        self.assertEqual(self.session.store.data['resolution'], [288, 360])
        probe = subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-of', 'json', converted['videoPath']], capture_output=True, check=True)
        streams = json.loads(probe.stdout)['streams']
        video = next(s for s in streams if s['codec_type'] == 'video')
        self.assertEqual((video['width'], video['height']), (288, 512))
        self.assertAlmostEqual(float(video['duration']), 4, delta=.1)
        self.assertTrue(any(s['codec_type'] == 'audio' for s in streams))
        for stamp, channel in ((.25, 0), (2.25, 2)):
            frame = self.frame(converted['videoPath'], stamp)
            self.assertGreater(frame.getpixel((80, 5))[channel], 180)
            self.assertGreater(frame.getpixel((80, 140))[channel], 180)
        with self.assertRaisesRegex(ProjectReadError, '4:5'):
            self.act('fill-behind', jobId=converted['jobId'], path=str(self.root / 'twice.mp4'))

    def test_home_conversion_needs_no_open_project(self):
        from app.service.protocol import handle_message
        source = self.root / 'source.mp4'
        subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=288x360:r=24:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', str(source)], check=True, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        fresh = ProjectSession()
        def command(params):
            return handle_message(json.dumps({'version': 1, 'id': 'home', 'command': 'video.fill-behind', 'params': params}), fresh)
        try:
            self.assertFalse(command({'action': 'start', 'source': str(source), 'path': str(source)})['ok'])
            result = command({'action': 'start', 'source': str(source), 'path': str(self.root / 'home.mp4')})
            self.assertTrue(result['ok'], result)
            job = result['result']
            deadline = time.monotonic() + 20
            while job['state'] == 'rendering' and time.monotonic() < deadline:
                time.sleep(.05); job = command({'action': 'status', 'jobId': job['jobId']})['result']
            self.assertEqual(job['state'], 'ready', job['message'])
            self.assertEqual(job['resolution'], [288, 512]); self.assertAlmostEqual(job['duration'], 1, delta=.1)
            self.assertIsNone(fresh.summary)
            self.assertFalse(command({'action': 'status', 'jobId': 'stale'})['ok'])
            self.assertFalse(command({'action': 'start', 'source': str(self.root / 'red.png'), 'path': str(self.root / 'bad.mp4')})['ok'])
        finally: fresh.close()

    def test_caption_apply_is_undoable_preserves_unknowns_and_panel_timings(self):
        before=copy.deepcopy(self.session.store.data); self.apply(grouping='2', normal_color='12ab34', font_size=80)
        data=self.session.store.data
        self.assertEqual(data['caption_settings']['normal_color'],'12AB34'); self.assertEqual(data['caption_color_format'],'rgb')
        self.assertEqual(data['future'],{'keep':1}); self.assertEqual(data['panels'],before['panels']); self.assertEqual(data['source_words'],self.words)
        self.assertEqual(len(data['captions']),2)
        self.session.history(self.id,1,'undo'); self.assertEqual(self.session.store.data,before)
        self.session.history(self.id,2,'redo'); self.assertEqual(self.session.store.data['caption_settings']['font_size'],80)
        self.session.save(self.id,3); self.session.open(str(self.filename)); self.id=self.session.summary['projectId']
        self.assertEqual(self.act('read')['settings']['font_size'],80)

    def test_unchanged_caption_settings_preserve_revision(self):
        self.apply(); revision=self.session.store.revision; self.apply(); self.assertEqual(self.session.store.revision,revision)

    def test_legacy_bgr_conversion_and_unknown_style_metadata(self):
        self.session.store.data['caption_settings']={'normal_color':'0000FF','futureStyle':12}
        self.assertEqual(self.act('read')['settings']['normal_color'],'FF0000')
        self.apply(normal_color='FF0000'); self.assertEqual(self.session.store.data['caption_settings']['futureStyle'],12)

    def test_invalid_settings_are_atomic_and_stale_commands_reject(self):
        for key,value in [('font_size',True),('outline',21),('font','bad,font'),('timing_offset',float('nan')),('normal_color','zzzzzz'),('grouping','500')]:
            with self.assertRaises(ProjectReadError): self.apply(**{key:value})
        self.assertEqual(self.session.store.revision,0)
        settings=asdict(CaptionSettings())
        with self.assertRaises(ProjectReadError): self.session.command(self.id,0,'caption.settings',{'settings':settings,'resolution':[161,284],'fps':24})
        self.apply()
        with self.assertRaises(ProjectReadError): self.session.export_action(self.id,0,'preview',{})
        with self.assertRaises(ProjectReadError): self.act('status',jobId='old')

    def test_preflight_blocks_final_without_words_but_allows_silent_preview(self):
        data=self.session.store.data; data.update(audio_path='',words=[],source_words=[],script_text='')
        self.session.sync(); page=self.act('read'); self.assertTrue(page['exportIssues']); self.assertFalse(page['previewIssues'])
        with self.assertRaises(ProjectReadError): self.act('export',path=str(self.root/'final.mp4'))

    def test_preflight_blocks_missing_crop_music_and_invalid_motion(self):
        self.session.store.data['panels'][0]['crop_path']='missing.png'; self.session.store.data['panels'][1]['effect']='bad'
        self.session.store.data.update(background_music_enabled=True,background_music_path='missing.wav'); self.session.sync()
        page=self.act('read'); self.assertTrue(any('crop' in x for x in page['previewIssues'])); self.assertTrue(any('Music' in x for x in page['previewIssues']))
        self.assertFalse(any('Music' in x for x in page['exportIssues']))
        with self.assertRaises(ProjectReadError): self.act('preview')
        data=self.session.store.data;data['panels'][0].pop('crop_path');data['panels'][1].update(effect='zoom_in',start_time=1);data['background_music_enabled']=False;self.session.sync()
        self.assertTrue(any('overlap' in issue for issue in self.act('read')['previewIssues']))

    def test_output_cannot_replace_project_or_sources_and_requires_mp4(self):
        self.apply()
        for filename in ('voice.wav','project.json','red.png','file.txt'):
            with self.assertRaises(ProjectReadError): self.act('export',path=str(self.root/filename))
        source=self.root/'source.mp4'; source.write_bytes(b'original'); self.session.audio['path']=str(source)
        with self.assertRaisesRegex(ProjectReadError,'distinct'): self.act('export',path=str(source))
        self.assertEqual(source.read_bytes(),b'original')

    def test_cut_preview_and_final_preserve_samples_panel_order_captions_and_duration(self):
        self.session.command(self.id,0,'transcript.cut',{'first':1,'last':3}); self.apply(font_size=100,vertical_position=1450)
        for mode in ('preview','export'):
            job=self.finished(self.act(mode,**({'path':str(self.root/'final.mp4')} if mode=='export' else {})))
            self.assertEqual(job['state'],'ready',job['message']); self.assertAlmostEqual(job['duration'],2,delta=.05)
            output=Path(job['videoPath']); red=self.frame(output,.25); blue=self.frame(output,1.25)
            self.assertGreater(red.getpixel((10,10))[0],200); self.assertGreater(blue.getpixel((10,10))[2],200)
            self.assertGreater(sum(r>150 and g>150 and b<100 for r,g,b in red.crop((0,170,160,260)).getdata()),10)
            pcm=subprocess.run(['ffmpeg','-loglevel','error','-i',str(output),'-vn','-ac','1','-ar','16000','-f','s16le','-'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)).stdout
            samples=struct.unpack('<'+'h'*(len(pcm)//2),pcm)
            a=sum(abs(v) for v in samples[4000:8000])/4000; b=sum(abs(v) for v in samples[20000:24000])/4000
            self.assertAlmostEqual(b/a,4,delta=.25); self.assertAlmostEqual(len(samples)/16000,2,delta=.12)
            self.assertEqual((self.root/'voice.wav').read_bytes(),self.source)

    def test_cancel_removes_partial_and_preserves_previous_output(self):
        self.apply(); output=self.root/'final.mp4'; output.write_bytes(b'previous-output'); entered=threading.Event()
        def slow(project,filename,**kwargs):
            Path(filename).write_bytes(b'partial'); entered.set(); kwargs['cancel'].wait(5); raise RuntimeError('cancelled')
        with patch('app.service.exports.render',side_effect=slow):
            job=self.act('export',path=str(output)); self.assertTrue(entered.wait(2)); stopped=self.act('cancel',jobId=job['jobId'])
        self.assertEqual(stopped['state'],'cancelled'); self.assertEqual(output.read_bytes(),b'previous-output'); self.assertFalse(list(self.root.glob('*.partial.mp4')))

    def test_narration_export_copies_encoded_video_and_mixes_music(self):
        self.apply()
        music = self.root / 'music.wav'
        audio_file(music, (10000,))
        original = self.root / 'chapter.mp4'
        companion = self.root / 'chapter-yt.mp4'
        self.session.store.data.update(background_music_enabled=True, background_music_path='music.wav')
        self.session.sync()

        def stream_hash(path, stream):
            return subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(path), '-map', f'0:{stream}:0',
                                            '-c', 'copy', '-f', 'hash', '-hash', 'sha256', '-'],
                                           creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))

        with patch('app.renderer.YT_BACKGROUND_MUSIC', music):
            job = self.finished(self.act('export', path=str(original)))
            self.assertEqual(job['state'], 'ready', job['message'])
            self.assertEqual(job['videoPath'], str(original))
            self.assertIn(companion.name, job['message'])
            self.assertEqual(stream_hash(original, 'v'), stream_hash(companion, 'v'))
            self.assertNotEqual(stream_hash(original, 'a'), stream_hash(companion, 'a'))
            saved = companion.read_bytes()
            job = self.finished(self.act('export', path=str(original)))
            self.assertEqual(job['state'], 'ready', job['message'])
            self.assertIn('already exists', job['message'])
            self.assertEqual(companion.read_bytes(), saved)

    def test_failure_and_external_output_change_preserve_previous_video(self):
        self.apply(); output=self.root/'final.mp4'; output.write_bytes(b'old')
        def changed(project,filename,**kwargs): Path(filename).write_bytes(b'fake valid-sized video'*4); output.write_bytes(b'external change')
        with patch('app.service.exports.render',side_effect=changed): job=self.finished(self.act('export',path=str(output)))
        self.assertEqual(job['state'],'error'); self.assertIn('changed',job['message']); self.assertEqual(output.read_bytes(),b'external change'); self.assertFalse(list(self.root.glob('*.partial.mp4')))
        with patch('app.service.exports.render',side_effect=RuntimeError('decoder failed')): job=self.finished(self.act('export',path=str(output)))
        self.assertEqual(job['state'],'error'); self.assertIn('decoder failed',job['message'])

    def test_project_revision_cancels_obsolete_render(self):
        self.apply(); entered=threading.Event()
        def slow(project,filename,**kwargs): entered.set(); kwargs['cancel'].wait(3); raise RuntimeError('cancelled')
        with patch('app.service.exports.render',side_effect=slow):
            job=self.act('preview'); self.assertTrue(entered.wait(2)); self.session.command(self.id,1,'project.rename',{'name':'Changed'})
        self.assertEqual(self.session.renders.snapshot()['state'],'cancelled')
        with self.assertRaises(ProjectReadError): self.act('status',jobId=job['jobId'])

    def test_ass_colors_timing_offset_and_reserved_text_are_safe(self):
        self.apply(normal_color='FF0000',highlight_color='00FF00',timing_offset=.25)
        from app.service.exports import model_for_render
        model=model_for_render(self.session.store.data,self.session.store.path,self.session.panels,self.session.audio)
        model.captions[0].words[0].text=r'{\pos(1,1)}'; ass=self.root/'caption.ass';write_ass(model,str(ass)); text=ass.read_text(encoding='utf-8-sig')
        self.assertIn('&H000000FF',text);self.assertIn('0:00:00.25',text);self.assertNotIn(r'{\pos(',text)

    def test_render_anchor_is_used_for_zoom(self):
        self.assertIn("x='0'",motion_filter('zoom_in','left',160,284,24,1))
        self.assertIn("y='ih-ih/zoom'",motion_filter('zoom_in','bottom',160,284,24,1))

    def test_external_source_change_prevents_publishing_a_mixed_revision(self):
        self.apply(); output=self.root/'final.mp4'; output.write_bytes(b'previous')
        def changed(project,filename,**kwargs):
            Path(filename).write_bytes(b'fake video'*10); (self.root/'red.png').write_bytes(b'external media change')
        with patch('app.service.exports.render',side_effect=changed): job=self.finished(self.act('export',path=str(output)))
        self.assertEqual(job['state'],'error'); self.assertIn('Source media changed',job['message']); self.assertEqual(output.read_bytes(),b'previous')

    def test_missing_ffmpeg_and_malformed_segments_offer_recovery(self):
        with patch.dict(os.environ,{'MANHWA_FFMPEG':str(self.root/'missing-ffmpeg.exe')}):
            self.assertTrue(any('FFmpeg' in x for x in self.act('read')['previewIssues']))
        self.session.store.data['segments']=[{'text':'bad','start':'x','end':1}]
        with self.assertRaisesRegex(ProjectReadError,'timing'): self.apply()
        self.assertEqual(self.session.store.revision,0)

    def test_rendered_crop_motion_and_caption_offset_match_saved_settings(self):
        crop=self.root/'crop.png'
        image=Image.new('RGB',(320,284)); image.putdata([(round(x*255/319),180,0) for y in range(284) for x in range(320)]); image.save(crop)
        original=crop.read_bytes(); data=self.session.store.data
        data['panels']=data['panels'][:1];data['panels'][0].update(end_time=2,crop_path='crop.png',effect='slide_right')
        data.update(words=self.words[:2],source_words=self.words[:2],script_text='one two');self.session.sync();self.apply(timing_offset=.5,font_size=90)
        job=self.finished(self.act('export',path=str(self.root/'motion.mp4')));self.assertEqual(job['state'],'ready',job['message'])
        first=self.frame(job['videoPath'],.1);last=self.frame(job['videoPath'],1.8)
        self.assertGreater(first.getpixel((80,100))[1],150);self.assertGreater(last.getpixel((80,100))[0]-first.getpixel((80,100))[0],8)
        yellow=lambda frame:sum(r>220 and g>220 and b<100 for r,g,b in frame.crop((0,170,160,260)).getdata())
        self.assertEqual(yellow(first),0);self.assertGreater(yellow(last),10);self.assertEqual(crop.read_bytes(),original)

    def test_fractional_panel_boundaries_do_not_accumulate_video_drift(self):
        data=self.session.store.data
        data['panels']=[{'path':'red.png','original_file':'red.png','start_time':i*.115,'end_time':(i+1)*.115} for i in range(10)]
        word={'text':'one','start':0,'end':1.15};data.update(words=[word],source_words=[word],script_text='');self.session.sync();self.apply()
        job=self.finished(self.act('export',path=str(self.root/'fractional.mp4')));self.assertEqual(job['state'],'ready',job['message'])
        raw=subprocess.run(['ffmpeg','-loglevel','error','-i',job['videoPath'],'-map','0:v:0','-f','rawvideo','-pix_fmt','gray','-'],stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)).stdout
        self.assertEqual(len(raw),160*284*round(1.15*24))


if __name__=='__main__': unittest.main()
