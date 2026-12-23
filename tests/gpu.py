# A cartridge that draws random regions of a random texture in every way the GPU has: turned, scaled,
# mirrored, off the screen, all blending modes and colours, clears. usage: gpu.py SEED OUTDIR
import random, struct, sys
random.seed(int(sys.argv[1])); out = sys.argv[2]
W, H = 157, 131
f = lambda x: struct.unpack('<I', struct.pack('<f', x))[0]
pix = []
for y in range(H):
    for x in range(W):
        a = random.choice([0, 255, 255, 255, random.randrange(256)])
        if (x // 16 + y // 16) % 3 == 0: a = 255
        if (x // 16 + y // 16) % 7 == 0: a = 0
        pix.append(random.getrandbits(24) | a << 24)
open(out + '/gpu.vtex', 'wb').write(b'V32-VTEX' + struct.pack('<II', W, H) + struct.pack('<%dI' % len(pix), *pix))
PORTS = ['GPU_ActiveBlending', 'GPU_MultiplyColor', 'GPU_ClearColor', 'GPU_RegionMinX', 'GPU_RegionMinY', 'GPU_RegionMaxX', 'GPU_RegionMaxY',
         'GPU_RegionHotspotX', 'GPU_RegionHotspotY', 'GPU_DrawingPointX', 'GPU_DrawingPointY', 'GPU_DrawingScaleX', 'GPU_DrawingScaleY', 'GPU_DrawingAngle', 'GPU_Command']
rows = []
for i in range(1500):
    cmd = random.choice([0x11, 0x12, 0x12, 0x13, 0x14, 0x14])
    if random.random() < .03: cmd = 0x10
    x = [random.randrange(-6, W + 6) for _ in 'ab']; y = [random.randrange(-6, H + 6) for _ in 'ab']
    if random.random() < .8: x.sort(); y.sort()
    c = random.choice([0xFFFFFFFF, 0xFFFFFFFF, random.getrandbits(32), random.getrandbits(24) | 0xFF000000, 0x80FFFFFF])
    s = [random.choice([1.0, -1.0, 2.0, 0.5, random.uniform(-4, 4)]) for _ in 'ab']
    rows.append([random.choice([0x20, 0x20, 0x21, 0x22]), c, random.getrandbits(32) if random.random() < .7 else 0xFF000000 | random.getrandbits(24),
                 x[0], y[0], x[1], y[1], random.randrange(0, W), random.randrange(0, H), random.randrange(-60, 700), random.randrange(-60, 420),
                 f(s[0]), f(s[1]), f(random.choice([0.0, 1.5707963, 3.1415927, random.uniform(-7, 7)])), cmd])
a = ['OUT GPU_SelectedTexture, 0', 'OUT GPU_SelectedRegion, 0', 'MOV R1, __data', 'MOV R3, %d' % len(rows), '__next:', 'MOV R5, 6', '__draw:']
for p in PORTS: a += ['MOV R2, [R1]', 'IADD R1, 1', 'OUT %s, R2' % p]
a += ['ISUB R3, 1', 'MOV R4, R3', 'IEQ R4, 0', 'JT R4, __end', 'ISUB R5, 1', 'JT R5, __draw', 'WAIT', 'JMP __next', '__end:', 'WAIT', 'JMP __end', '__data:']
a += ['integer 0x%08X' % (v & 0xFFFFFFFF) for r in rows for v in r]
open(out + '/gpu.asm', 'w').write('\n'.join(a) + '\n')
open(out + '/gpu.xml', 'w').write('<?xml version="1.0"?>\n<rom-definition version="1.0"><rom type="cartridge" title="gpu" version="1.0" /><binary path="gpu.vbin" />'
    '<textures><texture path="gpu.vtex" /></textures><sounds /></rom-definition>\n')
