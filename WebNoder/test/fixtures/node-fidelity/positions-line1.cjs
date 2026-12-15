try{require('assert').ok(null)}catch(e){console.log(JSON.stringify(e.message))};console.log('line 1 position', new Error('x').stack.split('\n')[1].match(/:(\d+:\d+)\)?$/)[1]);
