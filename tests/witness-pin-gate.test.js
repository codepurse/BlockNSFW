// Adding a witness asks for the PIN when one is set, sealed or not.
//
// A witness's code is accepted in every PIN box (Settings and the popup), so
// a witness is as good as the PIN. Until 2.0.9 only a sealed pairing asked
// for the PIN, so anyone at the computer could make a pact, pair their own
// phone, and get past a PIN they didn't know.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadOptions({ pin, seal, pinAccepted }) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'options.js'), 'utf8');
  const accessCode = fs.readFileSync(path.join(__dirname, '..', 'shared', 'access-code.js'), 'utf8');
  const calls = { modals: [], pinPrompts: [], secrets: 0 };
  const context = {
    chrome: { storage: { local: {}, session: {} }, runtime: {} },
    window: {},
    document: { addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } },
    crypto: require('node:crypto').webcrypto,
    console,
    setTimeout: (fn) => setTimeout(fn, 0),
    // options.js reads these off `self` when it loads.
    Totp: {
      generateSecret() { calls.secrets += 1; return 'SECRET'; },
      otpauthUri() { return 'otpauth://totp/Pact?secret=SECRET'; },
      formatSecret(s) { return s; },
    },
    QrCode: { encode() { return { size: 21 }; }, toPath() { return ''; } },
  };
  context.self = context;
  vm.createContext(context);
  vm.runInContext(accessCode, context);
  vm.runInContext(source, context);

  // The page's own helpers, replaced with stand-ins. The intro answers with
  // the seal choice; every later dialog is cancelled, which ends the flow
  // right after the step under test.
  context.getPIN = async () => pin;
  context.createModal = async (config) => {
    calls.modals.push(config.title);
    return calls.modals.length === 1 ? { seal } : null;
  };
  context.showVerifyPINModal = async (label) => {
    calls.pinPrompts.push(label);
    return pinAccepted;
  };
  return { context, calls };
}

test('with a PIN, adding an unsealed witness asks for it first', async () => {
  const { context, calls } = loadOptions({ pin: 'stored-pin', seal: false, pinAccepted: true });
  await context.pairWitnessFlow();
  assert.deepEqual(calls.pinPrompts, ['add a witness']);
  assert.equal(calls.modals[1], 'Ask them to scan this');
});

test('a refused PIN stops the pairing before any key is made', async () => {
  const { context, calls } = loadOptions({ pin: 'stored-pin', seal: false, pinAccepted: false });
  await context.pairWitnessFlow();
  assert.deepEqual(calls.pinPrompts, ['add a witness']);
  assert.equal(calls.secrets, 0);
  assert.deepEqual(calls.modals, ['Add a witness']);
});

test('sealing still asks for the PIN, in its own words', async () => {
  const { context, calls } = loadOptions({ pin: 'stored-pin', seal: true, pinAccepted: true });
  await context.pairWitnessFlow();
  assert.deepEqual(calls.pinPrompts, ['hand your PIN to your witness']);
});

test('without a PIN, adding a witness asks for nothing new', async () => {
  const { context, calls } = loadOptions({ pin: null, seal: false, pinAccepted: false });
  await context.pairWitnessFlow();
  assert.deepEqual(calls.pinPrompts, []);
  assert.equal(calls.secrets, 1);
  assert.equal(calls.modals[1], 'Ask them to scan this');
});
