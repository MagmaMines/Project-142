export interface User {
  id: number;
  name: string;
}
export function greet(user: User): string {
  return `hello ${user.name}`;
}
export const sum = (a: number, b: number): number => a + b;
