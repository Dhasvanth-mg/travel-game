import wave,struct,math,tempfile,pathlib
with wave.open(str(pathlib.Path(tempfile.gettempdir())/'travel-tone.wav'),'wb') as f:
    f.setparams((1,2,8000,0,'NONE',''))
    f.writeframes(b''.join(struct.pack('<h',int(500*math.sin(i*.3))) for i in range(24000)))
