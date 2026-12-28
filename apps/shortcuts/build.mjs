/**
 * Writes the three iPhone Shortcuts as property lists.
 *
 *   Zap        sends what you copied (Back Tap)
 *   Hop        fetches the newest thing sent to you (Action Button)
 *   Zap file   sends photos and files from the share sheet
 *
 * iOS only imports signed Shortcuts, and signing needs a Mac signed in to iCloud:
 *   plutil -convert binary1 -o Zap.shortcut unsigned/Zap.plist
 *   shortcuts sign --mode anyone --input Zap.shortcut --output signed/Zap.shortcut
 * Without a Mac, build them on an iPhone from the steps in the app, then share
 * them as iCloud links and paste those into the owner dashboard.
 */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { DEFAULT_BACKEND } from '../../packages/core/src/config.ts';

// The same source always gives the same file, so changes are easy to review.
let count = 0;
const uuid = () => createHash('sha256').update(`zaphop ${++count}`).digest('hex').slice(0, 32).toUpperCase().replace(/(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');

const API = `${DEFAULT_BACKEND.url}/functions/v1/hop`;

// Property list -------------------------------------------------------------

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function xml(v) {
  if (typeof v === 'string') return `<string>${esc(v)}</string>`;
  if (typeof v === 'boolean') return v ? '<true/>' : '<false/>';
  if (typeof v === 'number') return `<integer>${v}</integer>`;
  if (Array.isArray(v)) return `<array>${v.map(xml).join('')}</array>`;
  return `<dict>${Object.entries(v).map(([k, x]) => `<key>${esc(k)}</key>${xml(x)}`).join('')}</dict>`;
}
const plist = (v) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">${xml(v)}</plist>\n`;

// Building blocks -----------------------------------------------------------

const action = (id, params = {}) => ({ WFWorkflowActionIdentifier: `is.workflow.actions.${id}`, WFWorkflowActionParameters: { UUID: uuid(), ...params } });
const from = (a, name) => ({ Type: 'ActionOutput', OutputUUID: a.WFWorkflowActionParameters.UUID, OutputName: name });
const INPUT = { Type: 'ExtensionInput' };
/** A whole value, passed along as it is. */
const pass = (ref) => ({ Value: ref, WFSerializationType: 'WFTextTokenAttachment' });
/** Text, with references dropped in where the array has objects. */
function text(...parts) {
  let string = '';
  const attachmentsByRange = {};
  for (const p of parts) {
    if (typeof p === 'string') string += p;
    else { attachmentsByRange[`{${string.length}, 1}`] = p; string += '\uFFFC'; }
  }
  return { Value: { string, attachmentsByRange }, WFSerializationType: 'WFTextTokenString' };
}
const dictionary = (o) => ({
  Value: { WFDictionaryFieldValueItems: Object.entries(o).map(([k, v]) => ({ WFItemType: 0, WFKey: text(k), WFValue: v })) },
  WFSerializationType: 'WFDictionaryFieldValue',
});
const call = (route, code, more = {}) => action('downloadurl', {
  WFURL: `${API}${route}`, ShowHeaders: true, WFHTTPHeaders: dictionary({ 'x-zaphop-code': text(code) }), ...more });
const value = (dict, key) => action('getvalueforkey', { WFInput: pass(dict), WFDictionaryKey: key });
const say = (...parts) => action('notification', { WFNotificationActionTitle: 'ZapHop', WFNotificationActionBody: text(...parts), WFNotificationActionSound: false });

/** If / Otherwise. `test` is 'any' (has any value) or a string to equal. */
function when(ref, test, yes, no = []) {
  const GroupingIdentifier = uuid();
  const step = (mode, more = {}) => action('conditional', { GroupingIdentifier, WFControlFlowMode: mode, ...more });
  return [
    step(0, { WFInput: { Type: 'Variable', Variable: pass(ref) }, ...(test === 'any' ? { WFCondition: 100 } : { WFCondition: 4, WFConditionalActionString: test }) }),
    ...yes, ...(no.length ? [step(1), ...no] : []), step(2)];
}

const code = () => action('gettext', { WFTextActionText: '' });
const workflow = (color, glyph, actions, more = {}) => ({
  WFWorkflowActions: actions,
  WFWorkflowClientVersion: '2605.0.5',
  WFWorkflowMinimumClientVersion: 900,
  WFWorkflowMinimumClientVersionString: '900',
  WFWorkflowHasOutputFallback: false,
  WFWorkflowIcon: { WFWorkflowIconStartColor: color, WFWorkflowIconGlyphNumber: glyph },
  WFWorkflowImportQuestions: [{ ActionIndex: 0, Category: 'Parameter', ParameterKey: 'WFTextActionText', DefaultValue: '', Text: 'Paste the code ZapHop gave you.' }],
  WFWorkflowInputContentItemClasses: [],
  WFWorkflowOutputContentItemClasses: [],
  WFWorkflowTypes: [],
  WFQuickActionSurfaces: [],
  ...more,
});
const ORANGE = 4251333119, BLUE = 463140863;

// The Shortcuts --------------------------------------------------------------

function zap() {
  const key = code();
  const k = from(key, 'Text');
  // Links are read as text. Sent as a file, iOS would fetch the page instead.
  const images = action('detect.images', { WFInput: pass({ Type: 'Clipboard' }) });
  const picture = call('/send', k, { WFHTTPMethod: 'POST', WFHTTPBodyType: 'File', WFRequestVariable: pass(from(images, 'Images')) });
  const words = call('/send', k, { WFHTTPMethod: 'POST', WFHTTPBodyType: 'Json', WFJSONValues: dictionary({ text: text({ Type: 'Clipboard' }) }) });
  const m1 = value(from(picture, 'Contents of URL'), 'message');
  const m2 = value(from(words, 'Contents of URL'), 'message');
  return workflow(ORANGE, 59511, [key, images, ...when(from(images, 'Images'), 'any',
    [picture, m1, say(from(m1, 'Dictionary Value'))], [words, m2, say(from(m2, 'Dictionary Value'))])]);
}

function hop() {
  const key = code();
  const got = call('/get', from(key, 'Text'));
  const res = from(got, 'Contents of URL');
  const kind = value(res, 'kind'), words = value(res, 'text'), link = value(res, 'url'), message = value(res, 'message');
  const k = from(kind, 'Dictionary Value');
  const file = action('downloadurl', { WFURL: text(from(link, 'Dictionary Value')) });
  const f = pass(from(file, 'Contents of URL'));
  return workflow(BLUE, 59653, [key, got, kind, message,
    ...when(k, 'text', [words, action('setclipboard', { WFInput: pass(from(words, 'Dictionary Value')) })]),
    ...when(from(link, 'Dictionary Value'), 'any', [file, ...when(k, 'media', [action('savetocameraroll', { WFInput: f })], [action('documentpicker.save', { WFInput: f, WFAskWhereToSave: true })])]),
    say(from(message, 'Dictionary Value'))].flatMap((a) => (a.WFWorkflowActionIdentifier.endsWith('conditional') && a.WFWorkflowActionParameters.WFCondition === 100 ? [link, a] : [a])));
}

function zapFile() {
  const key = code();
  const GroupingIdentifier = uuid();
  const start = action('repeat.each', { GroupingIdentifier, WFControlFlowMode: 0, WFInput: pass(INPUT) });
  const item = { Type: 'Variable', VariableName: 'Repeat Item' };
  const name = action('getitemname', { WFInput: pass(item) });
  const send = call('/send', from(key, 'Text'), { WFHTTPMethod: 'POST', WFHTTPBodyType: 'File', WFRequestVariable: pass(item) });
  send.WFWorkflowActionParameters.WFHTTPHeaders = dictionary({ 'x-zaphop-code': text(from(key, 'Text')), 'x-title': text(from(name, 'Name')) });
  const m = value(from(send, 'Contents of URL'), 'message');
  return workflow(ORANGE, 59493, [key, start, name, send, m, action('repeat.each', { GroupingIdentifier, WFControlFlowMode: 2 }), say(from(m, 'Dictionary Value'))], {
    WFWorkflowTypes: ['ActionExtension'],
    WFWorkflowInputContentItemClasses: ['WFImageContentItem', 'WFPhotoMediaContentItem', 'WFAVAssetContentItem', 'WFPDFContentItem', 'WFGenericFileContentItem'],
  });
}

fs.rmSync('unsigned', { recursive: true, force: true });
fs.mkdirSync('unsigned');
for (const [name, w] of Object.entries({ Zap: zap(), Hop: hop(), 'Zap file': zapFile() })) fs.writeFileSync(`unsigned/${name}.plist`, plist(w));
console.log('Wrote', fs.readdirSync('unsigned').join(', '));
