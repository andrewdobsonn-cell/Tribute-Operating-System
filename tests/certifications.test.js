/* Certification rule — assertions against availability_core.js.
 *
 * Run: node tests/certifications.test.js
 *
 * Maryland renamed GNA to CNA-I and CNA to CNA-II, and Viv holds both
 * spellings. The Analyzer's filter has to treat each pair as one certification,
 * and must never offer a CNA-II to someone asking for a GNA.
 */
const path = require('path');
require(path.join(__dirname, '..', 'availability_core.js'));
const A = globalThis.TributeAvailability;

let pass = 0, fail = 0;
const t = (n, c) => { c ? pass++ : (fail++, console.log('  FAIL: ' + n)); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const md = (designation, tags) => ({ state: 'Maryland', designation, tags: tags || 'baltimore' });
const ma = (designation, tags) => ({ state: 'Massachusetts', designation, tags: tags || 'boston' });

t('CNA-I is a GNA', eq(A.certsOf(md('CNA-I')), ['gna']));
t('old GNA spelling is a GNA', eq(A.certsOf(md('GNA')), ['gna']));
t('CNA1 spelling is a GNA', eq(A.certsOf(md('CNA1')), ['gna']));
t('cna 1 with a space is a GNA', eq(A.certsOf(md('cna 1')), ['gna']));
t('CNA-II is CNA-II', eq(A.certsOf(md('CNA-II')), ['cna2']));
t('CNA2 spelling is CNA-II', eq(A.certsOf(md('CNA2')), ['cna2']));
t('old plain CNA in Maryland is CNA-II', eq(A.certsOf(md('CNA')), ['cna2']));
t('plain CNA outside Maryland stays plain', eq(A.certsOf(ma('CNA')), ['cna']));
t('PCA is not a certification here', eq(A.certsOf(md('PCA')), []));
t('HHA is not a certification here', eq(A.certsOf(ma('HHA')), []));
t('no designation, no tags', eq(A.certsOf({}), []));
t('designation as an object', eq(A.certsOf({ state: 'MD', designation: { text: 'CNA-I' } }), ['gna']));

t('Med-Tech tag still read', eq(A.certsOf(md('PCA', 'baltimore, Med-Tech')), ['med-tech']));
t('Med-Tech tag plus GNA designation', eq(A.certsOf(md('CNA-I', 'baltimore,med-tech')), ['med-tech', 'gna']));
t('gna tag counts too', eq(A.certsOf(md('', 'baltimore,GNA')), ['gna']));
t('cna tag on a GNA does not double up', eq(A.certsOf(md('CNA-I', 'baltimore,cna')), ['gna']));

t('GNA filter finds a GNA', A.holdsCert(['gna'], 'gna'));
t('GNA filter does not offer a CNA-II', !A.holdsCert(['cna2'], 'gna'));
t('GNA filter does not offer a plain CNA', !A.holdsCert(['cna'], 'gna'));
t('CNA-II filter does not offer a GNA', !A.holdsCert(['gna'], 'cna2'));
t('CNA filter finds a GNA', A.holdsCert(['gna'], 'cna'));
t('CNA filter finds a CNA-II', A.holdsCert(['cna2'], 'cna'));
t('CNA filter finds a plain CNA', A.holdsCert(['cna'], 'cna'));
t('CNA filter does not offer Med-Tech alone', !A.holdsCert(['med-tech'], 'cna'));
t('Med-Tech filter is exact', A.holdsCert(['med-tech', 'gna'], 'med-tech') && !A.holdsCert(['gna'], 'med-tech'));
t('empty list holds nothing', !A.holdsCert([], 'gna') && !A.holdsCert(null, 'cna'));

t('every key has a card label and a filter label',
  A.CERT_TAGS.every(k => A.CERT_LABEL[k] && A.CERT_FILTER_LABEL[k]));

console.log(`certifications: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
