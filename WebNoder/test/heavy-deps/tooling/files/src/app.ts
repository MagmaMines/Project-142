import { chunk } from 'lodash-es';
import { greet, type User } from './lib.js';
export const users: User[] = [
  { id: 1, name: 'Ada' },
  { id: 2, name: 'Linus' },
  { id: 3, name: 'Grace' },
];
export const pages = chunk(users, 2).length;
console.log(greet(users[0]) + ' pages=' + pages);
