import pyarrow.fs as fs, pyarrow.parquet as pq, os, ssl
def FS():
    k = {}
    p = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
    if p: k['proxy_options'] = p
    ca = next((c for c in ['/root/.ccr/ca-bundle.crt', ssl.get_default_verify_paths().cafile, '/etc/ssl/cert.pem'] if c and os.path.exists(c)), None)
    if ca:
        try: return fs.S3FileSystem(anonymous=True, region='us-west-2', tls_ca_file_path=ca, **k)
        except TypeError: pass
    return fs.S3FileSystem(anonymous=True, region='us-west-2', **k)
BASE='overturemaps-us-west-2/release/2026-12-16.0/'
