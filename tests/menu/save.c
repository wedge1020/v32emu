#include "video.h"
#include "input.h"
#include "time.h"
#include "memcard.h"
#include "string.h"
#include "misc.h"
void main( void )
{
    game_signature sig = "SAVETEST";
    int runs = 0; int state = 0;
    if( !card_is_connected() ) state = 1;
    else if( card_is_empty() ) { state = 2; card_write_signature( &sig ); card_write_data( &runs, sizeof(game_signature), 1 ); }
    else if( !card_signature_matches( &sig ) ) state = 3;
    else { state = 4; card_read_data( &runs, sizeof(game_signature), 1 ); runs++; card_write_data( &runs, sizeof(game_signature), 1 ); }
    select_gamepad( 0 );
    int x = 100;
    while( true )
    {
        int[ 20 ] t;
        clear_screen( color_blue );
        itoa( runs, t, 10 ); print_at( 40, 40, "runs " ); print_at( 120, 40, t );
        itoa( state, t, 10 ); print_at( 40, 80, "state " ); print_at( 120, 80, t );
        print_at( 40, 120, "card" ); if( card_is_connected() ) print_at( 120, 120, "1" ); else print_at( 120, 120, "0" );
        if( gamepad_right() > 0 ) x += 2;
        if( gamepad_button_start() > 0 ) x = 100;
        print_at( x, 200, "@" );
        end_frame();
    }
}
