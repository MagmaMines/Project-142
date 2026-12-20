require('reflect-metadata');
const assert = require('assert');
const { validate, IsEmail, Length, Min, IsOptional, ValidateNested } = require('class-validator');
const { plainToInstance, instanceToPlain, Type, Expose, Exclude } = require('class-transformer');
const { Entity, PrimaryGeneratedColumn, Column, OneToMany, ManyToOne, getMetadataArgsStorage } = require('typeorm');
// Decorators applied as plain functions (what TypeScript emits).
const dec = (decorators, target, key) => decorators.forEach(d => d(target, key));
class Address { }
dec([Length(2, 30)], Address.prototype, 'city');
class Signup { }
dec([IsEmail()], Signup.prototype, 'email');
dec([Length(8, 64)], Signup.prototype, 'password');
dec([IsOptional(), Min(18)], Signup.prototype, 'age');
dec([ValidateNested(), Type(() => Address)], Signup.prototype, 'address');
dec([Exclude({ toPlainOnly: true })], Signup.prototype, 'password');
dec([Expose()], Signup.prototype, 'email');
(async () => {
  const good = plainToInstance(Signup, { email: 'a@b.io', password: 'supersecret', age: 30, address: { city: 'Rome' } });
  assert.ok(good.address instanceof Address);
  assert.deepEqual(await validate(good), []);
  const bad = plainToInstance(Signup, { email: 'nope', password: 'short', age: 3, address: { city: 'X' } });
  const errs = await validate(bad);
  assert.deepEqual(errs.map(e => e.property).sort(), ['address', 'age', 'email', 'password']);
  assert.equal(instanceToPlain(good).password, undefined);
  class User { } class Post { }
  Entity('users')(User);
  dec([PrimaryGeneratedColumn()], User.prototype, 'id');
  Column({ type: 'varchar', length: 120 })(User.prototype, 'name');
  OneToMany(() => Post, p => p.author)(User.prototype, 'posts');
  Entity('posts')(Post);
  dec([PrimaryGeneratedColumn('uuid')], Post.prototype, 'id');
  ManyToOne(() => User, u => u.posts)(Post.prototype, 'author');
  const storage = getMetadataArgsStorage();
  assert.ok(storage.tables.some(t => t.name === 'users'));
  assert.ok(storage.columns.some(c => c.target === User && c.propertyName === 'name' && c.options.length === 120));
  assert.ok(storage.relations.some(r => r.target === Post && r.relationType === 'many-to-one'));
  console.log('PASS typeorm-validators');
})().catch(e => { console.error(e); process.exit(1); });
