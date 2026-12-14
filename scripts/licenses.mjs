import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const text=async file=>(await readFile(resolve('node_modules',file),'utf8')).trim()
const contents=[
  'URSim Web — third-party assets and software',
  [
    'The UR3e, UR5e, UR10e and UR16e GLBs use meshes by Universal Robots A/S',
    'from Universal_Robots_ROS2_Description at d2d53bb3dd80ff343852c01464474fd2aee18453.',
    'Converted from COLLADA, with joint-frame transforms and web materials applied.',
    'https://github.com/UniversalRobots/Universal_Robots_ROS2_Description/tree/d2d53bb3dd80ff343852c01464474fd2aee18453',
    'See ur-description.txt in this directory for the original BSD-3-Clause license.',
    '',
    'Environment maps (CC0 1.0), both by Sergej Majboroda, via Poly Haven',
    'https://polyhaven.com/a/machine_shop_02',
    'https://polyhaven.com/a/empty_warehouse_01',
    'https://creativecommons.org/publicdomain/zero/1.0/',
    '',
    'Universal Robots, URSim and PolyScope belong to their respective owners.',
    'The optional official simulator is obtained separately and is not included here.',
    'This independent software is not an official Universal Robots product.'
  ].join('\n')
]
for(const pkg of ['three','react','react-dom','scheduler','lucide-react','ws','@novnc/novnc']){
  const {name,version}=JSON.parse(await text(pkg+'/package.json'))
  const paths=pkg==='@novnc/novnc'?
    ['LICENSE.txt','AUTHORS','docs/LICENSE.MPL-2.0','docs/LICENSE.BSD-2-Clause',
      'docs/LICENSE.BSD-3-Clause','docs/LICENSE.OFL-1.1','vendor/pako/LICENSE']:['LICENSE']
  const lines=[name+' '+version]
  if(pkg==='@novnc/novnc'){
    lines.push('Unmodified source code of noVNC core and its bundled dependencies:',
       'https://registry.npmjs.org/@novnc/novnc/-/novnc-'+version+'.tgz',
       'https://github.com/novnc/noVNC/tree/v'+version)
  }
  for(const path of paths)lines.push(path+'\n\n'+await text(pkg+'/'+path))
  contents.push(lines.join('\n\n'))
}
await writeFile('public/licenses/third-party.txt',contents.join('\n\n'+'='.repeat(78)+'\n\n')+'\n')
