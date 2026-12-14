import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'

const result=await build({
  configFile:false,mode:'static',plugins:[react()],base:'./',publicDir:false,
  build:{write:false,cssCodeSplit:false,modulePreload:false,
    rolldownOptions:{input:'src/main.tsx',output:{codeSplitting:false}}}
})
const chunks=result.output.filter(file=>file.type==='chunk')
const styles=result.output.filter(file=>file.fileName.endsWith('.css'))
assert.equal(chunks.length,1)
assert.equal(styles.length,1)
assert.equal(chunks[0].imports.length,0)
const resources=[]
for(const [folder,mime] of [['robots','model/gltf-binary'],['env','image/vnd.radiance']]){
  for(const filename of (await readdir('public/'+folder)).sort()){
    if(!/\.(hdr|glb)$/.test(filename))continue
    const key=folder+'/'+filename
    const binary=await readFile('public/'+key)
    resources.push('<script type="application/octet-stream" data-mime="'+mime+'" id="resource-'+key+'">'+binary.toString('base64')+'</script>')
  }
}
const notices=[await readFile('LICENSE','utf8')]
for(const file of ['third-party.txt','ur-description.txt']){
  notices.push(await readFile('public/licenses/'+file,'utf8'))
}
const icon=(await readFile('public/icon.svg')).toString('base64')
const inline=text=>text.replaceAll(/<\/script/ig,'<\\/script')
const output=(await readFile('index.html','utf8'))
  .replace('./icon.svg','data:image/svg+xml;base64,'+icon)
  .replace('</head>',()=>'<style>'+styles[0].source+'</style>\n  </head>')
  .replace('<script type="module" src="/src/main.tsx"></script>',()=>[
    ...resources,
    '<script type="text/plain" id="notices">'+inline(notices.join('\n\n'))+'</script>',
    '<script type="module">'+inline(chunks[0].code)+'</script>'
  ].join('\n'))
await mkdir('release',{recursive:true})
await writeFile('release/URSim-Web.html',output)
console.log('release/URSim-Web.html', (Buffer.byteLength(output)/1048576).toFixed(1),'MiB')
