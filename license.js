// Local test build: activation, machine binding, and expiry are disabled.
// This module does not read, create, or validate license files.
'use strict';
const machineCode = () => 'TEST-BUILD';
const status = () => ({
  ok: true,
  testBuild: true,
  machine: machineCode(),
  name: 'MiroXcut Test',
  exp: 0,
  contact: '',
  prot: ''
});
module.exports = { init: () => {}, status, activate: () => status(), machineCode };
