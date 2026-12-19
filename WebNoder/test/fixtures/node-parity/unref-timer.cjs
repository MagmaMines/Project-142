setTimeout(() => console.log('unref fired (Node never prints this)'), 300).unref();
setTimeout(() => console.log('ref fired'), 50);
