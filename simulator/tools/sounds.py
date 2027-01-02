"""tools/sounds.py: ../sounds/*.mp3 (Morgan's recordings) -> public/sounds/*.mp3, cut to single barks/lines and levelled. Needs ffmpeg."""
import os, subprocess as sp, numpy as np
H = os.path.dirname(os.path.abspath(__file__)); I, O = f'{H}/../../sounds', f'{H}/../public/sounds'; os.makedirs(O, exist_ok=True); SR = 44100
#  out: (source, start, end, loudest 50 ms in dB, channels, kbit/s, fade in, fade out)
V = lambda s, a, b: (s, a, b, -11, 1, 80, .008, .06)
C = {'v_sit': V('sit', 0, .72), 'v_laydown': V('liedown', 0, 1.15), 'v_spin': V('spin', 0, .95), 'v_speak': V('speak', 0, .8), 'v_come': V('come', .78, 1.45), 'v_quiet': V('quiet1', .45, 1.25), 'v_good': V('good', .1, 1.1),
     'v_coach': V('coachmode', .05, 1.85), 'v_guardian': V('silent_guardian', 0, 2.15), 'v_talk': ('talking', .25, 3.3, -11, 1, 96, .01, .1), 'classical': ('classical', 1.1, 84, -14, 1, 72, .02, 3.5),
     'theme_apartment': ('dayshift', 0, 58.6, -14, 2, 112, .01, .6), 'theme_mansion': ('residentevilmusic', .1, 59, -14, 2, 112, .05, .8),
     'z_growl0': ('zombie_dogs', .75, 2.72, -13, 1, 80, .05, .2), 'z_growl1': ('zombie_dogs', 5.78, 7.34, -13, 1, 80, .05, .2), 'z_growl2': ('zombie_dogs', 7.36, 8.92, -13, 1, 80, .05, .2),
     'z_bark0': ('zombie_dogs', 3.16, 3.62, -10, 1, 80, .01, .1), 'z_bark1': ('zombie_dogs', 4.1, 4.58, -10, 1, 80, .01, .08), 'z_bark2': ('zombie_dogs', 4.62, 5.1, -10, 1, 80, .01, .1),
     'z_eat': ('zombie_eat_treat', 1.2, 3.75, -14, 1, 80, .03, .25), 'z_pant': ('zombie_panting', .35, 9.65, -16, 1, 64, .04, .04)}
for i, (f, a, b) in enumerate([(1, .08, .62), (1, .86, 1.14), (1, 1.78, 2.08), (1, 2.34, 2.66), (2, .98, 1.34), (2, 1.72, 2.1), (3, .42, .72), (3, 2.26, 2.58), (4, .26, .62), (4, 1.86, 2.24)]): C[f'pom{i}'] = (f'pom_bark{f}', a, b, -10, 1, 80, .006, .05)
for out, (src, a, b, top, ch, kb, fi, fo) in C.items():
    clean = [] if src in ('classical', 'dayshift', 'residentevilmusic') else ['-af', 'highpass=f=60,afftdn=nr=24:nf=-45:tn=1' + (',lowpass=f=4200,lowpass=f=4200' if out[0] == 'z' else '')]  # boosting a quiet clip also boosts its hiss
    x = np.frombuffer(sp.run(['ffmpeg', '-v', 'error', '-i', f'{I}/{src}.mp3', *clean, '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).reshape(-1, ch)[int(a * SR):int(b * SR)].copy()
    h = SR // 20; rms = max(np.sqrt((x[i:i + h] ** 2).mean()) for i in range(0, max(1, len(x) - h), h // 2)); x *= 10 ** (top / 20) / rms; x = np.where(abs(x) > .7, np.sign(x) * (.7 + .28 * np.tanh((abs(x) - .7) / .28)), x)  # soft ceiling at -0.2 dB
    for n, s in ((int(fi * SR), 1), (int(fo * SR), -1)):
        r = np.linspace(0, 1, n)[:, None] ** 1.5
        if s > 0: x[:n] *= r
        else: x[-n:] *= r[::-1]
    if out == 'z_pant':  # silent between breaths
        e = np.sqrt(np.convolve((x ** 2).mean(1), np.ones(1323) / 1323, 'same')); x *= np.convolve(np.clip((e / e.max() - .06) / .12, 0, 1), np.ones(1764) / 1764, 'same')[:, None]
    sp.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', str(ch), '-ar', str(SR), '-i', '-', '-map_metadata', '-1', '-b:a', f'{kb}k', f'{O}/{out}.mp3'], input=x.astype(np.float32).tobytes(), check=True)
print(len(C), 'sounds', sum(os.path.getsize(f'{O}/{f}') for f in os.listdir(O)) // 1024, 'KB')
