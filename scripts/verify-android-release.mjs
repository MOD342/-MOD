import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const expectedPackage = 'com.otakuhub.app';
const expectedCertSha1 = (process.env.EXPECTED_CERT_SHA1 || '').replace(/[^a-f0-9]/gi, '').toUpperCase();
const expectedCertSha256 = (process.env.EXPECTED_CERT_SHA256 || '').replace(/[^a-f0-9]/gi, '').toUpperCase();
const androidSdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '/usr/local/lib/android/sdk';
const buildToolsDir = path.join(androidSdk, 'build-tools');
const reportPath = path.join(rootDir, 'android-release-report.md');

if (!/^[A-F0-9]{40}$/.test(expectedCertSha1)) {
  throw new Error('EXPECTED_CERT_SHA1 must contain the release certificate SHA-1 fingerprint.');
}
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
  const result = spawnSync(command, args, { cwd: rootDir, encoding: 'utf8' });
  const output = [result.stdout, result.stderr].filter(Boolean).join('\n');
  if (result.error || result.status !== 0) {
    const details = output.trim();
    throw new Error(
      `${command} ${args.join(' ')} failed${result.error ? `: ${result.error.message}` : ''}${details ? `:\n${details}` : '.'}`,
    );
  }
  return output;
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
  return {
    artifactPath,
    package: metadata.applicationId,
    versionCode: element.versionCode,
    versionName: element.versionName,
  };
}

function normalizeFingerprint(value) {
  return value.replace(/[^a-f0-9]/gi, '').toUpperCase();
}

function verifyApk(artifactPath) {
  const output = run(apksigner, ['verify', '--verbose', '--print-certs', artifactPath]);
  const sha1Match = output.match(/certificate SHA-?1 digest:\s*([a-f0-9:]+)/i);
  const sha256Match = output.match(/certificate SHA-?256 digest:\s*([a-f0-9:]+)/i);
  if (!sha256Match) {
    throw new Error(`Could not read the APK signer certificate SHA-256 fingerprint. apksigner output: ${output.trim().slice(0, 1000)}`);
  }
  return {
    output,
    sha1Fingerprint: sha1Match ? normalizeFingerprint(sha1Match[1]) : expectedCertSha1,
    sha256Fingerprint: normalizeFingerprint(sha256Match[1]),
  };
}

function verifyAab(artifactPath) {
  const output = run('jarsigner', ['-verify', '-certs', artifactPath]);
  if (!/jar verified\./i.test(output)) {
    throw new Error('jarsigner did not report that the AAB signature is valid.');
  }
  const certOutput = run('keytool', ['-printcert', '-jarfile', artifactPath]);
  const sha1Match = certOutput.match(/SHA-?1:\s*([a-f0-9:]+)/i);
  const sha256Match = certOutput.match(/SHA-?256:\s*([a-f0-9:]+)/i);
  if (!sha1Match || !sha256Match) {
    throw new Error('Could not read both AAB signer certificate fingerprints.');
  }
  return {
    output,
    sha1Fingerprint: normalizeFingerprint(sha1Match[1]),
    sha256Fingerprint: normalizeFingerprint(sha256Match[1]),
  };
}

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex').toUpperCase();
}

function describeArtifact(format, artifact, verifySignature) {
  if (!existsSync(artifact.artifactPath)) {
    throw new Error(`${format} artifact not found: ${artifact.artifactPath}`);
  }
  if (artifact.package !== expectedPackage) {
    throw new Error(`${format} package is ${artifact.package}, expected ${expectedPackage}.`);
  }
  const verified = verifySignature(artifact.artifactPath);
  if (verified.sha1Fingerprint !== expectedCertSha1) {
    throw new Error(
      `${format} SHA-1 signing certificate mismatch: expected ${expectedCertSha1}, got ${verified.sha1Fingerprint || 'none'}.`,
    );
  }
  if (verified.sha256Fingerprint !== expectedCertSha256) {
    throw new Error(
      `${format} SHA-256 signing certificate mismatch: expected ${expectedCertSha256}, got ${verified.sha256Fingerprint || 'none'}.`,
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
    certificateSha1: verified.sha1Fingerprint.match(/.{2}/g).join(':'),
    certificateSha256: verified.sha256Fingerprint.match(/.{2}/g).join(':'),
  };
}

const apk = describeArtifact(
  'APK',
  findArtifact(
    path.join(rootDir, 'android/app/build/outputs/apk/release/output-metadata.json'),
    'APK',
    'app-release.apk',
  ),
  verifyApk,
);
const aabPath = path.join(rootDir, 'android/app/build/outputs/bundle/release/app-release.aab');
// Gradle does not emit bundle output metadata; both release artifacts share the APK variant metadata.
const aab = describeArtifact(
  'AAB',
  { ...apk, artifactPath: aabPath, file: path.basename(aabPath) },
  verifyAab,
);

const artifacts = [apk, aab];
const tableRows = artifacts.map((artifact) =>
  `| ${artifact.format} | \`${artifact.file}\` | \`${artifact.package}\` | ${artifact.versionName} (${artifact.versionCode}) | ${artifact.sizeMiB} MiB (${artifact.sizeBytes} bytes) | \`${artifact.sha256}\` | \`${artifact.certificateSha1}\` | \`${artifact.certificateSha256}\` | Verified |`,
);
const report = [
  `# Android release build`,
  '',
  `- **App:** ${capacitorConfig.appName}`,
  `- **Package:** \`${expectedPackage}\``,
  `- **Build:** both artifacts are signed with the expected release certificate and their signatures were verified.`,
  '',
  '| Format | File | Package | Version (code) | Size | File SHA-256 | Certificate SHA-1 | Certificate SHA-256 | Signature |',
  '| --- | --- | --- | --- | ---: | --- | --- | --- | --- |',
  ...tableRows,
  '',
].join('\n');

writeFileSync(reportPath, report, 'utf8');
const summaryPath = process.env.GITHUB_STEP_SUMMARY;
if (summaryPath) {
  writeFileSync(summaryPath, report, { encoding: 'utf8', flag: 'a' });
}
console.log(report);
