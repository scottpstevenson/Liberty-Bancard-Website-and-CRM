import hashlib,pathlib,subprocess,tempfile
base=pathlib.Path(__file__).parent
with tempfile.TemporaryDirectory() as tmp:
    d=pathlib.Path(tmp)
    sql=(base/'current-effects.sql').read_text()
    fixture=(base/'test-effects.sql').read_text()
    (d/'test.sql').write_text(fixture)
    actual=hashlib.md5(','.join(map(str,range(-12,0))).encode()).hexdigest()
    for expected in [False,True]:
        (d/'current-effects.sql').write_text(sql.replace('7bff75fda412807a3fc9e750a262a89c',actual) if expected else sql)
        r=subprocess.run(['psql','-Xq','-h','127.0.0.1','-p','55973','-d','liberty_integrated_1227_test','-f',str(d/'test.sql')],capture_output=True,text=True)
        if expected: assert r.returncode==0,r.stderr
        else: assert r.returncode and 'Review changed 0360 population' in r.stderr,r.stderr
print('PASS changed population rejected, exact fixture repaired twice and rolled back')
