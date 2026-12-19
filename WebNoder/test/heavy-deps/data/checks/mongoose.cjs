const assert = require('assert');
const mongoose = require('mongoose');
const address = new mongoose.Schema({ city: { type: String, required: true }, zip: { type: String, match: /^\d{5}$/ } }, { _id: false });
const userSchema = new mongoose.Schema({
  email: { type: String, required: true, lowercase: true, trim: true },
  age: { type: Number, min: 18, max: 130 },
  roles: { type: [String], enum: ['admin', 'user'], default: ['user'] },
  address,
  createdAt: { type: Date, default: Date.now },
}, { toJSON: { virtuals: true } });
userSchema.virtual('domain').get(function () { return this.email.split('@')[1]; });
userSchema.methods.isAdmin = function () { return this.roles.includes('admin'); };
userSchema.pre('validate', function () { if (this.email === 'blocked@x.io') this.invalidate('email', 'blocked'); });
const User = mongoose.model('User', userSchema);
const ok = new User({ email: '  Ann@Example.COM ', age: 30, address: { city: 'Lyon', zip: '69001' } });
assert.equal(ok.validateSync(), undefined);
assert.equal(ok.email, 'ann@example.com'); assert.equal(ok.domain, 'example.com'); assert.equal(ok.isAdmin(), false);
assert.ok(mongoose.isValidObjectId(ok._id));
const json = ok.toJSON(); assert.equal(json.domain, 'example.com'); assert.deepEqual(json.roles, ['user']);
const bad = new User({ age: 5, roles: ['root'], address: { zip: 'abc' } });
const errors = bad.validateSync().errors;
assert.deepEqual(Object.keys(errors).sort(), ['address.city', 'address.zip', 'age', 'email', 'roles.0']);
const q = User.find({ age: { $gte: 21 } }).select('email').sort({ age: -1 }).limit(5);
assert.deepEqual(q.getFilter(), { age: { $gte: 21 } }); assert.deepEqual(q.getOptions(), { sort: { age: -1 }, limit: 5 });
console.log('PASS mongoose');
