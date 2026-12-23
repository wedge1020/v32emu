// What a new project starts as: name -> { what, files() }
const V32TEMPLATES = (() => {
const picture = (w, h, draw) => new Promise(done => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'));
  c.toBlob(async b => done(new Uint8Array(await b.arrayBuffer())), 'image/png');
});
const wav = (seconds, wave) => {
  const n = Math.floor(44100 * seconds), v = new DataView(new ArrayBuffer(44 + n * 4)), tag = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  tag(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); tag(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, 44100, true);
  v.setUint32(28, 176400, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { const s = Math.max(-1, Math.min(1, wave(i / 44100))) * 32767; v.setInt16(44 + 4 * i, s, true); v.setInt16(46 + 4 * i, s, true); }
  return new Uint8Array(v.buffer);
};
return {
c: { what: 'C: text and a gamepad', files: async () => ({ 'main.c': `#include "video.h"
#include "input.h"
#include "time.h"

#title "Hello"

void main( void )
{
    int x = 280;
    int y = 160;

    select_gamepad( 0 );

    while( true )
    {
        int dx, dy;
        gamepad_direction( &dx, &dy );
        x += 3 * dx;
        y += 3 * dy;

        clear_screen( make_color_rgb( 16, 32, 72 ) );
        print_at( 20, 20, "Move with the arrows" );
        print_at( x, y, "Hello!" );
        end_frame();
    }
}
` }) },
sprite: { what: 'C: a sprite and a sound', files: async () => ({ 'main.c': `#include "video.h"
#include "audio.h"
#include "input.h"
#include "time.h"

#title "Bounce"
#texture TEX_BALL    "ball.png"
#sound   SND_BOUNCE  "bounce.wav"

#define BALL_SIZE 32

typedef struct
{
    int x, y;
    int dx, dy;
} ball;

// moves the ball; true if it has hit an edge of the screen
bool move_ball( ball* b )
{
    bool hit = false;

    b->x += b->dx;
    b->y += b->dy;

    if( b->x < 0 || b->x > screen_width - BALL_SIZE )
    {
        b->dx = -b->dx;
        hit = true;
    }
    if( b->y < 0 || b->y > screen_height - BALL_SIZE )
    {
        b->dy = -b->dy;
        hit = true;
    }
    return hit;
}

void main( void )
{
    ball b = { 100, 80, 3, 2 };

    select_texture( TEX_BALL );
    select_region( 0 );
    define_region_topleft( 0, 0, BALL_SIZE - 1, BALL_SIZE - 1 );
    select_gamepad( 0 );

    while( true )
    {
        // A stops the ball while it is held
        if( gamepad_button_a() < 0 )
          if( move_ball( &b ) )
            play_sound( SND_BOUNCE );

        clear_screen( color_black );
        select_texture( TEX_BALL );
        select_region( 0 );
        draw_region_at( b.x, b.y );
        end_frame();
    }
}
`, 'ball.png': await picture(32, 32, g => { g.imageSmoothingEnabled = false; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const r = Math.hypot(x - 15.5, y - 15.5), l = Math.hypot(x - 11, y - 10);
    if (r < 15.6) { g.fillStyle = l < 3.5 ? '#fff3c4' : l < 11 ? '#ffd060' : l < 18 ? '#f0923c' : '#b8502c'; g.fillRect(x, y, 1, 1); } } }),
  'bounce.wav': wav(0.12, t => 0.5 * Math.sign(Math.sin(2 * Math.PI * (520 - 1800 * t) * t)) * (1 - t / 0.12)) }) },
asm: { what: 'Assembly: text and a gamepad', files: async () => ({ 'main.asm': `; Moves a letter of the BIOS font with the gamepad

%title "Hello, assembly"

%define SPEED 3

    MOV  R0, 0
    OUT  INP_SelectedGamepad, R0
    MOV  R1, 316                    ; R1, R2: where the letter is
    MOV  R2, 170

_main_loop:
    ; left and right: a port above 0 says how many frames the control has been held
    IN   R0, INP_GamepadLeft
    IGT  R0, 0
    IMUL R0, SPEED
    ISUB R1, R0
    IN   R0, INP_GamepadRight
    IGT  R0, 0
    IMUL R0, SPEED
    IADD R1, R0
    IN   R0, INP_GamepadUp
    IGT  R0, 0
    IMUL R0, SPEED
    ISUB R2, R0
    IN   R0, INP_GamepadDown
    IGT  R0, 0
    IMUL R0, SPEED
    IADD R2, R0

    ; a dark green screen
    MOV  R0, 0xFF203000
    OUT  GPU_ClearColor, R0
    OUT  GPU_Command, GPUCommand_ClearScreen

    ; the letter: a region of texture -1, the BIOS's, with the character's code as its number
    MOV  R0, -1
    OUT  GPU_SelectedTexture, R0
    MOV  R0, '@'
    OUT  GPU_SelectedRegion, R0
    OUT  GPU_DrawingPointX, R1
    OUT  GPU_DrawingPointY, R2
    OUT  GPU_Command, GPUCommand_DrawRegion

    WAIT                            ; until the next frame
    JMP  _main_loop
` }) }
};
})();
if (typeof module !== 'undefined') module.exports = V32TEMPLATES;
