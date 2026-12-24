// What a new project starts as: name -> { what, files() }, and the language where the name is another word. Pages choose among them: data-templates
if (typeof V32LANG === 'undefined') globalThis.V32LANG = require('../lang/lang.js');
const V32TEMPLATES = (() => {
const { tr, many } = V32LANG, bytes = s => new TextEncoder().encode(s);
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
const ball = () => picture(32, 32, g => { g.imageSmoothingEnabled = false; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const r = Math.hypot(x - 15.5, y - 15.5), l = Math.hypot(x - 11, y - 10);
    if (r < 15.6) { g.fillStyle = l < 3.5 ? '#fff3c4' : l < 11 ? '#ffd060' : l < 18 ? '#f0923c' : '#b8502c'; g.fillRect(x, y, 1, 1); } } });
// 40 x 23 tiles, more than the screen's height of 360: brick around and inside, grass here and there
async function level() {
  const m = await V32TMX.read(bytes(V32TMX.blank(40, 23, 16, 16))), t = m.layers[0].tiles;
  m.sets.push({ first: 1, name: 'tiles', tw: 16, th: 16, columns: 4, count: 4, image: 'tiles.png', width: 64, height: 16 });
  for (let y = 0; y < 23; y++) for (let x = 0; x < 40; x++) t[y * 40 + x] = !x || !y || x === 39 || y >= 21 || x === 10 && y > 6 || y === 6 && x > 22 && x < 34 || y === 15 && x > 15 && x < 30 ? 3 : (x * 7 + y * 13) % 5 === 0 ? 2 : 0;
  return V32TMX.write(m);
}
const bounce = () => wav(0.12, t => 0.5 * Math.sign(Math.sin(2 * Math.PI * (520 - 1800 * t) * t)) * (1 - t / 0.12));
return {
c: { get what() { return tr('C: text and a gamepad'); }, files: async () => ({ 'main.c': `#include "video.h"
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
sprite: { needs: ['pixels'], language: 'c', get what() { return tr('C: a sprite and a sound'); }, files: async () => ({ 'main.c': `#include "video.h"
#include "audio.h"
#include "input.h"
#include "time.h"
#include "ball_regions.h"      // ${tr('from the texture editor: click ball.png, then Regions')}

#title "Bounce"
#texture TEX_BALL    "ball.png"
#sound   SND_BOUNCE  "bounce.wav"

#define BALL_SIZE 32

typedef struct
{
    int x, y;
    int dx, dy;
} ball;

// ${tr('moves the ball; true if it has hit an edge of the screen')}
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

    define_regions_ball( TEX_BALL );
    select_gamepad( 0 );

    while( true )
    {
        // ${tr('A stops the ball while it is held')}
        if( gamepad_button_a() < 0 )
          if( move_ball( &b ) )
            play_sound( SND_BOUNCE );

        clear_screen( color_black );
        select_texture( TEX_BALL );
        select_region( BALL_WHOLE );
        draw_region_at( b.x, b.y );
        end_frame();
    }
}
`, 'ball.png': await ball(), 'bounce.wav': bounce(), 'ball.regions': 'WHOLE 0 0 31 31 0 0\n', 'ball_regions.h': V32PIXELS.code(V32PIXELS.parse('WHOLE 0 0 31 31 0 0\n'), 'ball', 'c') }) },
map: { language: 'c', get what() { return tr('C: a tile map to walk on'); }, files: async () => ({ 'main.c': `#include "video.h"
#include "input.h"
#include "time.h"

#title "Tile map"
#texture TILES "tiles.png"
#tilemap LEVEL "level.tmx"      // ${tr('LEVEL[ y ][ x ], LEVEL_WIDTH, LEVEL_HEIGHT, LEVEL_TILE_WIDTH and LEVEL_TILE_HEIGHT')}

#define HERO 3                  // ${tr('the tiles, by their numbers in the picture: 0 is empty, 1 grass, 2 brick')}

// ${tr('is there brick at this pixel?')}
bool solid( int x, int y )
{
    return LEVEL[ y / LEVEL_TILE_HEIGHT ][ x / LEVEL_TILE_WIDTH ] == 2;
}

void main( void )
{
    int x = 320;
    int y = 176;

    select_gamepad( 0 );
    select_texture( TILES );

    for( int n = 0; n < 4; n++ )
    {
        select_region( n );
        define_region_topleft( 16 * n, 0, 16 * n + 15, 15 );
    }

    while( true )
    {
        int dx, dy;
        gamepad_direction( &dx, &dy );

        // ${tr('a step only where all four corners stay out of the brick')}
        if( !solid( x + 2 * dx, y ) && !solid( x + 15 + 2 * dx, y ) && !solid( x + 2 * dx, y + 15 ) && !solid( x + 15 + 2 * dx, y + 15 ) )
          x += 2 * dx;
        if( !solid( x, y + 2 * dy ) && !solid( x + 15, y + 2 * dy ) && !solid( x, y + 15 + 2 * dy ) && !solid( x + 15, y + 15 + 2 * dy ) )
          y += 2 * dy;

        clear_screen( make_color_rgb( 24, 28, 40 ) );

        for( int row = 0; row < LEVEL_HEIGHT; row++ )
          for( int column = 0; column < LEVEL_WIDTH; column++ )
            if( LEVEL[ row ][ column ] != 0 )
            {
                select_region( LEVEL[ row ][ column ] );
                draw_region_at( column * LEVEL_TILE_WIDTH, row * LEVEL_TILE_HEIGHT );
            }

        select_region( HERO );
        draw_region_at( x, y );
        end_frame();
    }
}
`, 'tiles.png': await picture(64, 16, g => {
  const dot = (c, x, y, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  dot('#2f6b3a', 16, 0, 16, 16); for (let i = 0; i < 26; i++) dot(i % 3 ? '#3d8248' : '#5aa35c', 16 + i * 7 % 16, i * 11 % 15, 1, 2);
  dot('#5b2f2a', 32, 0, 16, 16); for (let r = 0; r < 4; r++) for (let c = -1; c < 2; c++) { const x = 32 + c * 8 + (r % 2) * 4 + 1, a = Math.max(32, x), b = Math.min(48, x + 7); if (b > a) { dot('#b05a44', a, r * 4, b - a, 3); dot('#cf7c5e', a, r * 4, b - a, 1); } }
  dot('#ffd060', 50, 2, 12, 12); dot('#ffd060', 51, 1, 10, 14); dot('#1a1400', 53, 5, 2, 3); dot('#1a1400', 57, 5, 2, 3); dot('#b8502c', 53, 10, 6, 1);
}), 'level.tmx': bytes(await level()) }) },
lua: { get what() { return tr('Lua: text and a gamepad'); }, files: async () => ({ 'main.lua': `--#title "Hello, Lua"

x = 280
y = 160

function main()
    ioports.inp.gamepad = 0

    while true do
        -- ${tr('a direction above 0 says how many frames it has been held')}
        if ioports.inp.left  > 0 then x = x - 3 end
        if ioports.inp.right > 0 then x = x + 3 end
        if ioports.inp.up    > 0 then y = y - 3 end
        if ioports.inp.down  > 0 then y = y + 3 end

        ioports.gpu.clear(48, 24, 72)
        print(20, 20, "Move with the arrows")
        print(x, y, "Hello!")
        system.wait()
    end
end
` }) },
luasprite: { needs: ['pixels'], language: 'lua', get what() { return tr('Lua: a sprite and a sound'); }, files: async () => ({ 'main.lua': `--#title "Bounce"
--#texture ball_texture "ball.png"
--#sound   bounce_sound "bounce.wav"
--#include "ball_regions.lua"      -- ${tr('from the texture editor: click ball.png, then Regions')}

x, y = 100, 80
dx, dy = 3, 2

-- ${tr('moves the ball; true if it has hit an edge of the screen')}
function move_ball()
    local hit = false
    x = x + dx
    y = y + dy
    if x < 0 or x > 640 - 32 then
        dx = -dx
        hit = true
    end
    if y < 0 or y > 360 - 32 then
        dy = -dy
        hit = true
    end
    return hit
end

function main()
    define_regions_ball(ball_texture)
    ioports.inp.gamepad = 0

    while true do
        -- ${tr('A stops the ball while it is held')}
        if ioports.inp.A < 0 and move_ball() then
            sfx.play(bounce_sound)
        end

        ioports.gpu.clear("black")
        ioports.gpu.texture = ball_texture
        spr(BALL_WHOLE, x, y)
        system.wait()
    end
end
`, 'ball.png': await ball(), 'bounce.wav': bounce(), 'ball.regions': 'WHOLE 0 0 31 31 0 0\n', 'ball_regions.lua': V32PIXELS.code(V32PIXELS.parse('WHOLE 0 0 31 31 0 0\n'), 'ball', 'lua') }) },
cxx: { needs: ['pixels'], language: 'cpp', get what() { return tr('C++: a sprite and a sound'); }, files: async () => ({ 'main.cpp': `#include <v32/video.hpp>
#include <v32/audio.hpp>
#include <v32/input.hpp>
#include <v32/time.hpp>
#include "ball_regions.hpp"      // ${tr('from the texture editor: click ball.png, then Regions')}

#title "Bounce"
#texture BallTexture "ball.png"
#sound   BounceSound "bounce.wav"

const int BallSize = 32;

class Ball
{
    int x, y;
    int dx, dy;

public:
    Ball( int startX, int startY ) : x( startX ), y( startY ), dx( 3 ), dy( 2 ) {}

    // ${tr('moves the ball; true if it has hit an edge of the screen')}
    bool move()
    {
        bool hit = false;

        x += dx;
        y += dy;

        if( x < 0 || x > screen_width - BallSize )
        {
            dx = -dx;
            hit = true;
        }
        if( y < 0 || y > screen_height - BallSize )
        {
            dy = -dy;
            hit = true;
        }
        return hit;
    }

    void draw() const
    {
        select_texture( BallTexture );
        v32::draw( BALL_WHOLE, x, y );
    }
};

int main()
{
    Ball ball( 100, 80 );

    define_regions_ball( BallTexture );
    select_gamepad( 0 );

    while( true )
    {
        // ${tr('A stops the ball while it is held')}
        if( !v32::button_a() && ball.move() )
            play_sound( BounceSound );

        clear_screen( color_black );
        ball.draw();
        end_frame();
    }
}
`, 'ball.png': await ball(), 'bounce.wav': bounce(), 'ball.regions': 'WHOLE 0 0 31 31 0 0\n', 'ball_regions.hpp': V32PIXELS.code(V32PIXELS.parse('WHOLE 0 0 31 31 0 0\n'), 'ball', 'cpp') }) },
bas: { needs: ['pixels'], get what() { return tr('BASIC: a sprite and a sound'); }, files: async () => ({ 'main.bas': `'$TITLE: 'Bounce'
'$INCLUDE: 'ball_regions.bi'     (${tr('from the texture editor: click ball.png, then Regions')})
CONST BOUNCE = SOUNDFILE("bounce.wav")
CONST SIZE = 32

define_regions_ball TEXTURE("ball.png")
x = 100: y = 80
dx = 3: dy = 2

DO
    IF NOT PAD(4) THEN                       ' ${tr('A stops the ball while it is held')}
        x = x + dx
        y = y + dy
        hit = 0
        IF x < 0 OR x > 640 - SIZE THEN dx = -dx: hit = 1
        IF y < 0 OR y > 360 - SIZE THEN dy = -dy: hit = 1
        IF hit THEN PLAYSOUND BOUNCE
    END IF

    CLS
    SPRITE BALL_WHOLE, (x, y)
    LOCATE 1, 1: PRINT "A holds the ball"
    VSYNC
LOOP
`, 'ball.png': await ball(), 'bounce.wav': bounce(), 'ball.regions': 'WHOLE 0 0 31 31 0 0\n', 'ball_regions.bi': V32PIXELS.code(V32PIXELS.parse('WHOLE 0 0 31 31 0 0\n'), 'ball', 'bas') }) },
cs: { needs: ['pixels', 'tone'], get what() { return tr('C#: a sprite, a sound and music'); }, files: async () => ({ 'main.cs': `#title "Bounce"
#texture BallTexture "ball.png"
#sound   BounceSound "bounce.wav"
#tone    Tunes       "tunes.tone"
using Vircon32;

class Ball
{
    public const int Size = 32;
    public int X = 100, Y = 80;
    int dx = 3, dy = 2;

    // ${tr('moves the ball; true if it has hit an edge of the screen')}
    public bool Move()
    {
        bool hit = false;
        X += dx;
        Y += dy;
        if (X < 0 || X > Video.ScreenWidth - Size) { dx = -dx; hit = true; }
        if (Y < 0 || Y > Video.ScreenHeight - Size) { dy = -dy; hit = true; }
        return hit;
    }
}

static class Program
{
    static void Main()
    {
        var ball = new Ball();
        BallRegions.Define(BallTexture);    // ${tr('ball_regions.cs, from the texture editor')}
        Synth.Play(Tunes.theme);

        while (true)
        {
            // ${tr('A stops the ball while it is held')}
            if (!Gamepad.IsHeld(Button.A) && ball.Move())
                Audio.PlaySound(BounceSound);

            Video.ClearScreen(Color.Black);
            Video.SelectTexture(BallTexture);
            Video.SelectRegion(BallRegions.Whole);
            Video.DrawRegionAt(ball.X, ball.Y);
            Time.EndFrame();
        }
    }
}
`, 'ball.png': await ball(), 'bounce.wav': bounce(), 'tunes.tone': V32TONE.blank(), 'ball.regions': 'WHOLE 0 0 31 31 0 0\n', 'ball_regions.cs': V32PIXELS.code(V32PIXELS.parse('WHOLE 0 0 31 31 0 0\n'), 'ball', 'cs') }) },
asm: { get what() { return tr('Assembly: text and a gamepad'); }, files: async () => ({ 'main.asm': `; ${tr('Moves a letter of the BIOS font with the gamepad')}

%title "Hello, assembly"

%define SPEED 3

    MOV  R0, 0
    OUT  INP_SelectedGamepad, R0
    MOV  R1, 316                    ; ${tr('R1, R2: where the letter is')}
    MOV  R2, 170

_main_loop:
    ; ${tr('left and right: a port above 0 says how many frames the control has been held')}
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

    ; ${tr('a dark green screen')}
    MOV  R0, 0xFF203000
    OUT  GPU_ClearColor, R0
    OUT  GPU_Command, GPUCommand_ClearScreen

    ; ${tr("the letter: a region of texture -1, the BIOS's, with the character's code as its number")}
    MOV  R0, -1
    OUT  GPU_SelectedTexture, R0
    MOV  R0, '@'
    OUT  GPU_SelectedRegion, R0
    OUT  GPU_DrawingPointX, R1
    OUT  GPU_DrawingPointY, R2
    OUT  GPU_Command, GPUCommand_DrawRegion

    WAIT                            ; ${tr('until the next frame')}
    JMP  _main_loop
` }) }
};
})();
if (typeof module !== 'undefined') module.exports = V32TEMPLATES;
