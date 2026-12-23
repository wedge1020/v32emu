# Copied from the V32toC project (tests/frames.py).
# frames.py: a program that crosses many frame ends, inside blocks of several lengths, and
# records the cycle and frame counters seen in the middle of them. Output: the asm.
print("MOV R8, 0\nMOV R9, 0")
print("_again:")
for k, pad in enumerate((3, 5, 7, 11, 13, 2)):
    print("MOV R7, %d\n_loop%d:" % (9000 + 137 * k, k))
    print("IADD R1, 1\n" * pad, end="")
    print("IN R2, TIM_CycleCounter\nIN R3, TIM_FrameCounter")
    print("IMUL R8, 31\nIADD R8, R2\nXOR R8, R3")        # a running check of both
    print("PUSH R1\nCALL _sub%d\nPOP R1" % k)
    print("ISUB R7, 1\nMOV R6, R7\nIGT R6, 0\nJT R6, _loop%d" % k)
    print("MOV [%d], R8" % (256 + k))
    # a repeating instruction: it may end a frame between repeats
    print("MOV CR, 70000\nMOV SR, 0x1000\nMOV DR, 0x80000\nMOVS")
    print("IN R2, TIM_CycleCounter\nMOV [%d], R2" % (272 + k))
print("IADD R9, 1\nMOV [288], R9\nIN R2, TIM_FrameCounter\nMOV [289], R2\nJMP _again")
for k in range(6):
    print("_sub%d:\nIN R2, TIM_CycleCounter\n" % k + "IADD R4, R2\n" * (k + 1) + "IADD R8, R4\nRET")
