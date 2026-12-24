// smoke.c: a little of everything whose result must be the same on every computer: float math, integers, rotated and scaled drawing with blending,
// channels at odd speeds, the memory card, the random numbers. tests/smoke.sh runs it; smoke.v32 is built from it and checked in:
//   v32cc smoke.c -o smoke.asm --rom-xml smoke.xml --no-build-scripts && v32as smoke.asm && packrom smoke.xml -o smoke.v32
#include "video.h"
#include "audio.h"
#include "math.h"
#include "misc.h"
#include "time.h"
#include "memcard.h"

#title "smoke test"

int[ 4096 ] trail;                                      // all results, so that they are in the picture of RAM
int count;
game_signature mine = "v32emu smoke test  ";

void note( int word ) { trail[ count & 4095 ] = word; count++; }
void note_float( float f ) { int* p = (int*)&f; note( *p ); }

void main( void )
{
    srand( 12345 );
    if( card_is_connected() ) { card_write_signature( &mine ); note( card_signature_matches( &mine ) ); }
    int n = 0;
    while( true )
    {
        float t = n * 0.037 - 3.0;
        note_float( sin( t ) ); note_float( cos( t * 1.7 ) ); note_float( atan2( t, 0.3 + t * t ) ); note_float( pow( fabs( t ) + 0.01, 1.3 ) );
        note_float( log( n + 1.5 ) ); note_float( sqrt( n * 3.3 ) ); note_float( fmod( t * 100.0, 7.3 ) ); note_float( acos( sin( t ) ) );
        note( (int)( t * 1000003.0 ) ); note( rand() ); note( n * 7919 / 13 ); note( ( n * 7919 ) % 101 );

        clear_screen( make_color_rgb( n & 255, 40, 255 - ( n & 255 ) ) );
        select_texture( -1 );
        for( int i = 0; i < 24; i++ )
        {
            select_region( 33 + ( n + i * 5 ) % 90 );
            set_drawing_angle( t + i * 0.41 );
            set_drawing_scale( 1.0 + i * 0.23, 3.7 - i * 0.11 );
            set_multiply_color( make_color_rgba( 255 - i * 9, i * 10, n & 255, 90 + i * 6 ) );
            int[ 3 ] modes; modes[ 0 ] = blending_alpha; modes[ 1 ] = blending_add; modes[ 2 ] = blending_subtract;
            set_blending_mode( modes[ i % 3 ] );
            draw_region_rotozoomed_at( 20 + ( i * 97 + n * 3 ) % 600, 20 + ( i * 53 + n ) % 320 );
        }
        set_multiply_color( color_white ); set_blending_mode( blending_alpha );
        int[ 5 ] text; for( int d = 3, k = n; d >= 0; d-- ) { text[ d ] = '0' + k % 10; k /= 10; } text[ 4 ] = 0; print_at( 10, 10, text );

        if( n % 20 == 0 ) { select_channel( ( n / 20 ) % 16 ); set_channel_speed( 0.31 + ( n % 97 ) * 0.021 ); set_channel_volume( 0.4 + ( n % 7 ) * 0.08 ); assign_channel_sound( ( n / 20 ) % 16, -1 ); play_channel( ( n / 20 ) % 16 ); }
        if( n % 30 == 0 && card_is_connected() ) card_write_data( trail, sizeof( game_signature ), 64 );
        n++;
        end_frame();
    }
}
