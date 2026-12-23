# Copied from the V32toC project (tests/gen.py).
# Generates a torture-test cartridge: every data opcode on awkward values, results stored in RAM from 0x1000.
import random, struct, sys, math
random.seed(int(sys.argv[1])); N = int(sys.argv[2])
f2b = lambda f: struct.unpack('<I', struct.pack('<f', f))[0]
b2f = lambda b: struct.unpack('<f', struct.pack('<I', b))[0]
SPECIAL = [0, 1, 0xFFFFFFFF, 0x80000000, 0x7FFFFFFF, 2, 31, 32, 33, 0xFFFFFFDF, 0x7FC00000, 0xFFC00000, 0x7F800000,
           0xFF800000, 0x00000001, f2b(1.0), f2b(-1.0), f2b(0.5), f2b(-2.5), f2b(2.5), f2b(3e9), f2b(-3e9), f2b(1e38)]
def val():
    r = random.random()
    if r < .5: return random.choice(SPECIAL)
    if r < .7: return random.getrandbits(32)
    if r < .85: return random.randrange(-40, 41) & 0xFFFFFFFF
    return f2b(random.uniform(-100, 100))
INT2 = 'IEQ INE IGT IGE ILT ILE AND OR XOR SHL IADD ISUB IMUL IDIV IMOD IMIN IMAX'.split()
FLT2 = 'FEQ FNE FGT FGE FLT FLE FADD FSUB FMUL FDIV FMOD FMIN FMAX ATAN2 POW'.split()
ONE  = 'NOT BNOT ISGN IABS FSGN FABS FLR CEIL ROUND SIN ACOS LOG CIF CFI CIB CFB'.split()
def legal(op, a, b):              # keep away from the hardware errors (tested separately) and INT_MIN / -1
    fa, fb = b2f(a), b2f(b)
    if op in ('IDIV', 'IMOD'): return b != 0 and not (a == 0x80000000 and b == 0xFFFFFFFF)
    if op in ('FDIV', 'FMOD'): return fb != 0
    if op == 'ATAN2': return not (fa == 0 and fb == 0)
    if op == 'ACOS': return not (fa < -1 or fa > 1)
    if op == 'LOG': return not fa <= 0
    if op == 'POW': return not (fa < 0 and not (math.isnan(fb) or math.isinf(fb)) and fb != int(fb)) and not (fa < 0 and math.isnan(fb))
    return True
code, data = ['MOV R3, 0x1000'], []
def store(r): code.extend([f'MOV [R3], {r}', 'IADD R3, 1'])
def load(r, v, via_rom):
    if via_rom:                       # a value the C compiler cannot know at build time
        data.append(v); code.append(f'MOV {r}, [__d{len(data)-1}]')
    else: code.append(f'MOV {r}, 0x{v:08X}')
ops = INT2 + FLT2 + ONE
for i in range(N):
    op = ops[i % len(ops)]
    while True:
        a, b = val(), val()
        if legal(op, a, b): break
    via = random.random() < .5
    load('R1', a, via)
    if op in ONE: code.append(f'{op} R1')
    elif op in INT2 and random.random() < .4: code.append(f'{op} R1, 0x{b:08X}')
    else: load('R2', b, via); code.append(f'{op} R1, R2')
    store('R1')
# memory, block, stack and control flow
code += ['MOV R0, 0x2000', 'MOV R13, R0', 'MOV R12, 0x1000', 'MOV R11, 700', 'MOVS',
         'MOV R13, 0x2800', 'MOV R12, 0xABCD', 'MOV R11, 50', 'SETS',
         'MOV R13, 0x1000', 'MOV R12, 0x2000', 'MOV R11, 800', 'CMPS R1']
store('R1'); store('R11'); store('R12'); store('R13')
code += ['MOV R0, 0x1000', 'MOV R1, [R0+5]', 'MOV [R0+0x3000], R1', 'LEA R2, [R0+7]', 'MOV [0x3100], R2',
         'PUSH R1', 'PUSH R2', 'POP R4', 'POP R5', 'PUSH SP', 'POP R6', 'MOV R7, SP']
for r in ('R4', 'R5', 'R6', 'R7'): store(r)
code += ['MOV R0, 0', 'MOV R8, 100000', '__loop:', 'IADD R0, R8', 'IMUL R0, 31', 'MOV R9, __sub', 'CALL R9', 'CALL __sub',
         'ISUB R8, 1', 'MOV R2, R8', 'IGT R2, 0', 'JT R2, __loop', 'MOV R9, __end', 'JMP R9',
         '__sub:', 'XOR R0, 0x55', 'PUSH R0', 'POP R10', 'IN R10, TIM_CycleCounter', 'XOR R0, R10', 'RET', '__end:']
store('R0')
code += ['MOV R1, 1', 'JF R1, __bad', 'JT R1, __ok', '__bad:', 'HLT', '__ok:']
code += ['IN R1, TIM_FrameCounter', 'OUT INP_SelectedGamepad, 0', 'WAIT', 'IN R2, TIM_FrameCounter', 'ISUB R2, R1']
store('R2'); store('R3')
code.append('HLT')
code += [f'__d{i}:\ninteger 0x{v:08X}' for i, v in enumerate(data)]
print('\n'.join(code))
