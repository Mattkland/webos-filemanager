/* ============================================
   Matts Files — File & IPK Install Service
   Shells out to arcm (root) to install IPKs,
   lists directories, and downloads URLs natively
   (bypasses the TV's cross-origin fetch block).
   webOS 4.x compatible (Node 6 era).
   ============================================ */

'use strict';

var serviceApi = require('service-api');
var child_process = require('child_process');
var fs = require('fs');
var path = require('path');

var DL_DIR = '/tmp/mattsfiles';
var active = {};

function logLine(line) {
  try {
    serviceApi.emit('log', { line: String(line) });
  } catch (e) { /* ignore */ }
}

function safeName(url) {
  // Last path segment, sanitized, default to 'download.ipk'
  try {
    var m = String(url).match(/\/([^\/?#]+)(?:\?|#|$)/);
    var base = (m && m[1]) || 'download.ipk';
    base = base.replace(/[^A-Za-z0-9._-]/g, '_').slice(-60);
    if (base.indexOf('.ipk') === -1) base += '.ipk';
    return base;
  } catch (e) {
    return 'download.ipk';
  }
}

// --- Run a shell command, streaming output ---
function runShell(cmd, response) {
  logLine('$ ' + cmd);
  var child = child_process.spawn('/bin/sh', ['-c', cmd], {
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  var out = '';
  child.stdout.on('data', function (c) {
    out += c.toString('utf8');
    logLine(c.toString('utf8'));
  });
  child.stderr.on('data', function (c) {
    out += c.toString('utf8');
    logLine(c.toString('utf8'));
  });
  child.on('exit', function (code) {
    if (out) logLine(out.replace(/\s+$/g, ''));
    logLine('exit ' + code);
    response({ ok: code === 0, code: code || 0, output: out });
  });
  child.on('error', function (err) {
    response({ ok: false, error: err.message });
  });
}

// --- Command: install ---
function install(params, response) {
  var ipkPath = params && params.path;
  if (!ipkPath) {
    response({ ok: false, error: 'no path given' });
    return;
  }
  // arcm install --ipk <path>; fall back to ares-package install
  var cmd = "arcm install --ipk " + JSON.stringify(ipkPath) +
            " 2>&1 || ares-package --ipk " + JSON.stringify(ipkPath) + " 2>&1";
  runShell(cmd, response);
}

// --- Command: list ---
function list(params, response) {
  var dir = (params && params.path) || '/media/';
  // Use ls with a clean format; mark dirs with trailing /
  var cmd = 'ls -1F ' + JSON.stringify(dir) + ' 2>&1';
  var child = child_process.spawn('/bin/sh', ['-c', cmd], { stdio: ['ignore', 'pipe', 'pipe'] });
  var out = '';
  child.stdout.on('data', function (c) { out += c.toString('utf8'); });
  child.stderr.on('data', function (c) { out += c.toString('utf8'); });
  child.on('exit', function (code) {
    var entries = [];
    out.split('\n').forEach(function (line) {
      line = line.trim();
      if (!line) return;
      var isDir = line.charAt(line.length - 1) === '/';
      var name = line.replace(/[\/*@=]/g, '');
      if (!name) return;
      entries.push({ name: name, dir: isDir, path: (dir.replace(/\/+$/, '') + '/' + name) });
    });
    response({ ok: code === 0, path: dir, entries: entries });
  });
  child.on('error', function (err) {
    response({ ok: false, error: err.message });
  });
}

// --- Command: download ---
// Prefer curl; fall back to wget. Saves to /tmp/mattsfiles/<name>
function download(params, response) {
  var url = params && params.url;
  var name = (params && params.name) || safeName(url);
  if (!url) {
    response({ ok: false, error: 'no url given' });
    return;
  }
  if (!fs.existsSync(DL_DIR)) {
    try { fs.mkdirSync(DL_DIR, { recursive: true }); } catch (e) {}
  }
  var dest = DL_DIR + '/' + name;
  logLine('downloading -> ' + dest);
  var curlCmd = 'curl -L -sS -o ' + JSON.stringify(dest) + ' ' + JSON.stringify(url) +
                ' 2>&1 && echo __DONE__';
  var wgetCmd = 'wget -q -O ' + JSON.stringify(dest) + ' ' + JSON.stringify(url) +
                ' 2>&1 && echo __DONE__';
  var child = child_process.spawn('/bin/sh', ['-c', curlCmd + ' || ' + wgetCmd], {
    stdio: ['ignore', 'pipe', 'pipe']
  });
  var out = '';
  child.stdout.on('data', function (c) { out += c.toString('utf8'); });
  child.stderr.on('data', function (c) { out += c.toString('utf8'); });
  child.on('exit', function (code) {
    var ok = out.indexOf('__DONE__') !== -1 && fs.existsSync(dest);
    var size = 0;
    if (ok) { try { size = fs.statSync(dest).size; } catch (e) {} }
    logLine((ok ? 'saved ' : 'failed ') + dest + (ok ? ' (' + size + ' bytes)' : ' exit ' + code));
    response({
      ok: ok,
      path: ok ? dest : null,
      size: size,
      output: out
    });
  });
  child.on('error', function (err) {
    response({ ok: false, error: err.message });
  });
}

// --- Service lifecycle ---
serviceApi.onStart = function () {};
serviceApi.onStop = function () {};

module.exports = {
  install: install,
  list: list,
  download: download
};
