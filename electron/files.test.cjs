'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readFile, renameFile, saveFile } = require('./files.cjs');
const { readArgs, moduleForFile } = require('./launch.cjs');
const { latestClosing } = require('./currencies.cjs');

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gedition-'));

test('salva, lê de volta e não deixa arquivo temporário', async () => {
  const dir = folder();
  const file = path.join(dir, 'Relatório.docx');
  const saved = await saveFile({ path: file, data: Buffer.from('um') });
  const read = await readFile(file);
  assert.equal(read.data.toString(), 'um');
  assert.equal(read.version, saved.version);
  assert.equal(read.writable, true);
  assert.deepEqual(fs.readdirSync(dir), ['Relatório.docx']);
});

test('arquivo alterado por outro programa não é substituído sem perguntar', async () => {
  const file = path.join(folder(), 'a.xlsx');
  const { version } = await saveFile({ path: file, data: Buffer.from('meu') });
  fs.writeFileSync(file, 'de outra pessoa');
  fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
  const result = await saveFile({ path: file, data: Buffer.from('novo'), expected: version });
  assert.equal(result.conflict, true);
  assert.equal(fs.readFileSync(file, 'utf8'), 'de outra pessoa');
  // Depois de avisada, a pessoa pode substituir a versão que viu
  const forced = await saveFile({ path: file, data: Buffer.from('novo'), expected: result.version });
  assert.ok(forced.version);
  assert.equal(fs.readFileSync(file, 'utf8'), 'novo');
});

test('arquivo somente leitura avisa e continua como estava', async () => {
  const file = path.join(folder(), 'a.txt');
  fs.writeFileSync(file, 'antes');
  fs.chmodSync(file, 0o444);
  assert.equal((await readFile(file)).writable, false);
  assert.match((await saveFile({ path: file, data: Buffer.from('x') })).error, /somente leitura/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'antes');
  fs.chmodSync(file, 0o666);
});

test('renomear não apaga outro arquivo com o mesmo nome', async () => {
  const dir = folder();
  fs.writeFileSync(path.join(dir, 'a.docx'), 'a');
  fs.writeFileSync(path.join(dir, 'b.docx'), 'b');
  assert.match((await renameFile({ path: path.join(dir, 'a.docx'), name: 'b.docx' })).error, /Já existe/);
  assert.match((await renameFile({ path: path.join(dir, 'a.docx'), name: '..\\c.docx' })).error, /caracteres/);
  assert.equal((await renameFile({ path: path.join(dir, 'a.docx'), name: 'A.docx' })).path, path.join(dir, 'A.docx'));
  assert.equal(fs.readFileSync(path.join(dir, 'b.docx'), 'utf8'), 'b');
});

test('arquivo que não existe tem mensagem clara', async () => {
  assert.match((await readFile(path.join(folder(), 'x.docx'))).error, /não foi encontrado/);
});

test('argumentos do Windows viram o que cada janela abre', () => {
  const options = { cwd: path.resolve('/pasta'), exists: (p) => !p.endsWith('sumiu.docx') };
  assert.deepEqual(readArgs([], options), [{ module: null, file: null }]);
  assert.deepEqual(readArgs(['--module=slides'], options), [{ module: 'slides', file: null }]);
  assert.deepEqual(readArgs(['--module=toString', '--outra'], options), [{ module: null, file: null }]);
  // O arquivo manda: uma planilha aberta pelo atalho do Docs vai para o Sheets
  const at = (name) => path.resolve('/pasta', name);
  assert.deepEqual(readArgs(['--module=docs', 'a b.xlsx', at('c.docx')], options), [
    { module: 'sheets', file: at('a b.xlsx') },
    { module: 'docs', file: at('c.docx') },
  ]);
  assert.deepEqual(readArgs(['--module=docs', 'sumiu.docx'], options), [{ module: 'docs', file: null }]);
  assert.equal(moduleForFile('Ideias.gquadro'), 'quadro');
  assert.equal(moduleForFile('FOTO.PNG'), null);
});

test('cotação: vale o último fechamento', () => {
  const quote = (tipoBoletim, cotacaoVenda, dataHoraCotacao) => ({ tipoBoletim, cotacaoVenda, dataHoraCotacao });
  assert.deepEqual(
    latestClosing({ value: [quote('Fechamento', 5.1, '2026-12-23 13:00'), quote('Fechamento', 5.2, '2026-12-24 13:00'), quote('Abertura', 9, '2026-12-28 10:00')] }),
    { value: 5.2, date: '2026-12-24' }
  );
  assert.equal(latestClosing({ value: [] }), null);
});
