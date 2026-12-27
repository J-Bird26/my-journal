// Libraries the phone app needs, bundled into one file (www/js/libs.js) by the build script.
import Anthropic from '@anthropic-ai/sdk';
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { zipSync, unzipSync } from 'fflate';
window.JournalLibs = { Anthropic, scryptAsync, zipSync, unzipSync };
