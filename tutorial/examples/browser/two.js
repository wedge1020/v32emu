say('two.js sees counter = ' + counter);
say('two.js sees secret: ' + typeof secret, 'warn');
say('through the exported object: ' + counterAPI.peek());
say('window.counter = ' + window.counter + ', window.say is a ' + typeof window.say);
