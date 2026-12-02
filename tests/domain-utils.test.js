const test = require('node:test');
const assert = require('node:assert/strict');
const { baseDomain, hostMatches, hostOf, sameSite } = require('../domain-utils.js');

test('baseDomain handles common public suffixes and host normalization', () => {
  assert.equal(baseDomain('WWW.Example.COM.'), 'example.com');
  assert.equal(baseDomain('player.example.co.uk'), 'example.co.uk');
  assert.equal(baseDomain('player.example.com.br'), 'example.com.br');
});

test('IP addresses and single-label hosts are not collapsed', () => {
  assert.equal(baseDomain('192.168.1.12'), '192.168.1.12');
  assert.equal(baseDomain('[::1]'), '[::1]');
  assert.equal(baseDomain('localhost'), 'localhost');
  assert.equal(sameSite('192.168.1.12', '192.168.1.13'), false);
});

test('sameSite separates unrelated registrable domains', () => {
  assert.equal(sameSite('player.example.co.uk', 'example.co.uk'), true);
  assert.equal(sameSite('example.co.uk', 'other.co.uk'), false);
});

test('hostMatches accepts subdomains but not lookalike suffixes', () => {
  assert.equal(hostMatches('cdn.example.com', ['example.com']), true);
  assert.equal(hostMatches('notexample.com', ['example.com']), false);
  assert.equal(hostMatches('example.com', ['www.example.com']), false);
});

test('hostOf returns only HTTP(S) hostnames', () => {
  assert.equal(hostOf('https://www.example.com/path'), 'www.example.com');
  assert.equal(hostOf('about:blank'), '');
  assert.equal(hostOf('not a url'), '');
});
