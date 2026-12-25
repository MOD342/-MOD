import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const expectedPackage = 'com.otakuhub.app';
const expectedCertSha256 = (process.env.EXPECTED_CERT_SHA256 || '').replace(/[^a-f0-9]/gi, '').toUpperCase();
const androidSdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '/usr/local/lib/android/sdk';
const buildToolsDir = path.join(androidSdk, 'build-tools');
const reportPath = path.join(rootDir, 'android-release-report.md');

if (!/^[A-F0-9]{64}$/.test(expectedCertSha256)) {
  throw new Error('EXPECTED_CERT_SHA256 must contain the release certificate SHA-256 fingerprint.');
}

const capacitorConfig = JSON.parse(readFileSync(path.join(rootDir, 'capacitor.config.json'), 'utf8'));
if (capacitorConfig.appId !== expectedPackage) {
  throw new Error(`Unexpected Capacitor appId: ${capacitorConfig.appId}`);
}

const buildToolsVersions = existsSync(buildToolsDir)
  ? readdirSync(buildToolsDir).filter((entry) => existsSync(path.join(buildToolsDir, entry, 'apksigner')))
  : [];
buildToolsVersions.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
const apksigner = buildToolsVersions.length
  ? path.join(buildToolsDir, buildToolsVersions.at(-1), 'apksigner')
  : null;

if (!apksigner) {
  throw new Error(`Could not find apksigner under ${buildToolsDir}.`);
}

function run(command, args) {
  try {
    return execFileSync(command, args, { cwd: rootDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    const details = [error.stdout, error.stderr].filter(Boolean).join('\n').trim();
    throw new Error(`${command} ${args.join(' ')} failed${details ? `:\n${details}` : '.'}`);
  }
}

function findArtifact(metadataPath, expectedType, expectedFile) {
  if (!existsSync(metadataPath)) {
    throw new Error(`Gradle output metadata not found: ${metadataPath}`);
  }
  const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
  if (metadata.artifactType?.type !== expectedType) {
    throw new Error(`Expected ${expectedType} metadata in ${metadataPath}.`);
  }
  if (metadata.applicationId !== expectedPackage) {
    throw new Error(`${expectedType} package is ${metadata.applicationId}, expected ${expectedPackage}.`);
  }

  const element = metadata.elements?.find((item) => item.outputFile === expectedFile);
  if (!element || !Number.isInteger(element.versionCode) || !element.versionName) {
    throw new Error(`Could not read ${expectedType} version metadata for ${expectedFile}.`);
  }

  const artifactPath = path.join(path.dirname(metadataPath), element.outputFile);
  if (!existsSync(artifactPath)) {
    throw new Error(`${expectedType} artifact not found: ${artifactPath}`);
  }
  return { artifactPath, versionCode: element.versionCode, versionName: element.versionName };
}

function normalizeFingerprint(value) {
  return value.replace(/[^a-f0-9]/gi, '').toUpperCase();
}

function verifyApk(artifactPath) {
  const output = run(apksigner, ['verify', '--verbose', '--print-certs', artifactPath]);
  const match = output.match(/Signer #1 certificate SHA-256 digest:\s*([a-f0-9:]+)/i);
  if (!match) {
    throw new Error('Could not read the APK signer certificate SHA-256 fingerprint.');
  }
  return { output, fingerprint: normalizeFingerprint(match[1]) };
}

function verifyAab(artifactPath) {
  const output = run('jarsigner', ['-verify', '-verbose', '-certs', artifactPath]);
  if (!/jar verified\./i.test(output)) {
    throw new Error('jarsigner did not report that the AAB signature is valid.');
  }
  const certOutput = run('keytool', ['-printcert', '-jarfile', artifactPath]);
  const match = certOutput.match(/SHA256:\s*([a-f0-9:]+)/i);
  if (!match) {
    throw new Error('Could not read the AAB signer certificate SHA-256 fingerprint.');
  }
  return { output, fingerprint: normalizeFingerprint(match[1]) };
}

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex').toUpperCase();
}

function describeArtifact(format, metadataPath, expectedType, expectedFile, verifySignature) {
  const artifact = findArtifact(metadataPath, expectedType, expectedFile);
  const verified = verifySignature(artifact.artifactPath);
  if (verified.fingerprint !== expectedCertSha256) {
    throw new Error(
      `${format} signing certificate mismatch: expected ${expectedCertSha256}, got ${verified.fingerprint || 'none'}.`,
    );
  }

  const sizeBytes = statSync(artifact.artifactPath).size;
  return {
    format,
    file: path.basename(artifact.artifactPath),
    package: expectedPackage,
    versionName: artifact.versionName,
    versionCode: artifact.versionCode,
    sizeBytes,
    sizeMiB: (sizeBytes / 1024 / 1024).toFixed(2),
    sha256: sha256File(artifact.artifactPath),
    certificateSha256: verified.fingerprint.match(/.{2}/g).join(':'),
  };
}

const apk = describeArtifact(
  'APK',
  path.join(rootDir, 'android/app/build/outputs/apk/release/output-metadata.json'),
  'APK',
  'app-release.apk',
  verifyApk,
);
const aab = describeArtifact(
  'AAB',
  path.join(rootDir, 'android/app/build/outputs/bundle/release/output-metadata.json'),
  'BUNDLE',
  'app-release.aab',
  verifyAab,
);

const artifacts = [apk, aab];
const tableRows = artifacts.map((artifact) =>
  `| ${artifact.format} | \`${artifact.file}\` | \`${artifact.package}\` | ${artifact.versionName} (${artifact.versionCode}) | ${artifact.sizeMiB} MiB (${artifact.sizeBytes} bytes) | \`${artifact.sha256}\` | \`${artifact.certificateSha256}\` | Verified |`,
);
const report = [
  `# Android release build`,
  '',
  `- **App:** ${capacitorConfig.appName}`,
  `- **Package:** \`${expectedPackage}\``,
  `- **Build:** both artifacts are signed with the expected release certificate and their signatures were verified.`,
  '',
  '| Format | File | Package | Version (code) | Size | File SHA-256 | Signing certificate SHA-256 | Signature |',
  '| --- | --- | --- | --- | ---: | --- | --- | --- |',
  ...tableRows,
  '',
].join('\n');

writeFileSync(reportPath, report, 'utf8');
const summaryPath = process.env.GITHUB_STEP_SUMMARY;
if (summaryPath) {
  writeFileSync(summaryPath, report, { encoding: 'utf8', flag: 'a' });
}
console.log(report);
