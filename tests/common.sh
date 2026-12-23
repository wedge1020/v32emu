# Sourced by baseline.sh and compare.sh: the arguments of one run, the same for v32sim and the emulator.
# run_args OUTDIR BIOS CART INPUTFILE, then the program under test as "$@" (--dump is added by the caller)
FRAMES=${FRAMES:-2150}                 # from power-on; the BIOS takes about 250
SHOTS=${SHOTS:-100,250,450,700,1000,1300,1600,1850}   # cartridge frames
run_args() {
  _o=$1 _bios=$2 _cart=$3 _input=$4; shift 4
  "$@" -B "$_bios" -M "$_o/card.memc" --max-frames="$FRAMES" --fixed-clock --seed=1 \
    --input="$(python3 -I "$T/tool.py" input "$_input")" --screenshot-at="$SHOTS" \
    --screenshot-file="$_o/shot-%05d.png" --audio="$_o/audio.wav" --frame-stats="$_o/frames.csv" $DUMPARG "$_cart"
}
