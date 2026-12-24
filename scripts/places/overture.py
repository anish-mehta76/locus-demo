import pyarrow.fs as fs, pyarrow.parquet as pq, os
def FS():
    k={}
    p=os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
    if p: k['proxy_options']=p
    try: return fs.S3FileSystem(anonymous=True,region='us-west-2',tls_ca_file_path='/root/.ccr/ca-bundle.crt',**k)
    except TypeError:
        fs.initialize_s3(tls_ca_file_path='/root/.ccr/ca-bundle.crt') if False else None
        return fs.S3FileSystem(anonymous=True,region='us-west-2',**k)
BASE='overturemaps-us-west-2/release/2026-12-16.0/'
