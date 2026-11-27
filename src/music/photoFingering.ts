// Small printed digit samples. Match normalized silhouettes and reject uncertain shapes.
const samples = [
  ['11/11/11/11/11/11/11/10','01/11/01/01/01/01/11/11','10/10/10/10/10/10/10/11'],
  ['0110/1111/0011/0001/0011/0010/0100/1111/1111','01110/11111/10011/00010/00010/00100/01101/11111','00100/11110/10011/00011/00010/00110/01000/11111/01110'],
  ['00110/01111/00011/00010/00111/00011/00001/11110','1111/1011/0011/0111/0111/0001/1001/1110','01100/11110/00010/00110/01110/00011/00010/11110/10000','00100/01110/00010/00110/00110/00011/00011/11110/11000'],
  ['00010/00010/00110/01010/01010/11111/11111/00010','00010/00110/01110/01010/11111/11111/00010/00010'],
  ['0011/0111/1110/1111/0011/0001/0001/1111/1100','0111/0111/1110/1111/0001/0001/1001/1110','01110/01110/11110/01110/00011/00011/11010/11110'],
].map(group => group.map(pattern => pattern.split('/')))

export function readFingerDigits(mask: Uint8Array, width: number, height: number) {
  const seen = new Uint8Array(mask.length)
  const digits: {x: number; y: number; size: number; f: number}[] = []
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue
    const queue = [i]
    seen[i] = 1
    let left = width, right = 0, top = height, bottom = 0
    for (let j = 0; j < queue.length; j++) {
      const x = queue[j] % width, y = Math.floor(queue[j] / width)
      left = Math.min(left,x)
      right = Math.max(right,x)
      top = Math.min(top,y)
      bottom = Math.max(bottom,y)
      for (let row = Math.max(0,y-2); row <= Math.min(height-1,y+2); row++) {
        for (let col = Math.max(0,x-2); col <= Math.min(width-1,x+2); col++) {
          const n = row * width + col
          if (mask[n] && !seen[n]) { seen[n] = 1; queue.push(n) }
        }
      }
    }
    const w = right-left+1, h = bottom-top+1
    if (h < 5 || h > 65 || w > h || w/h < 0.09) continue
    const errors = samples.map(group => Math.min(...group.map(rows => {
      const sw = rows[0].length, sh = rows.length
      let mismatch = 0
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
        const sx = left + Math.floor((x+0.5)*w/sw)
        const sy = top + Math.floor((y+0.5)*h/sh)
        mismatch += Number(mask[sy*width+sx] !== Number(rows[y][x]))
      }
      return mismatch/(sw*sh) + Math.abs(w/h-sw/sh)*0.65
    })))
    const best = Math.min(...errors)
    if (best < 0.35) digits.push({x:(left+right)/2, y:(top+bottom)/2, size:h, f:errors.indexOf(best)+1})
  }
  return digits
}

const directions = Array.from({length:24}, (_,i) => [Math.cos(i*Math.PI/12),Math.sin(i*Math.PI/12)])

// Circled editorial numbers are a separate marking from the player's fingering.
export function circledNumber(gray: Uint8Array, width: number, space: number, x: number, y: number, hand: 'L'|'R', above: number, below: number) {
  const samples = [
    ['1','1','1','1','1','1','1','1'],
    ['0110','1001','0001','0001','0010','0100','1000','1111'],
    ['0110','0011','0001','0010','0011','0001','0001','1110'],
    ['00100','00011','00111','00011','01011','11111','00011','00010'],
  ]
  let best = 0
  let result: number | undefined
  for (let dx = -Math.ceil(space*.9); dx <= space*.9; dx+=Math.max(0.5,space/15)) {
    const cx = Math.round(x)+dx
    for (let offset = Math.round(space*1.6); offset < space*11; offset+=Math.max(0.5,space/15)) {
      const cy = Math.round(y) + (hand === 'R' ? -offset : offset)
      if (cy < above || cy >= below) continue
      for (const ratio of [1.03,1.10,1.17,1.24]) {
        const r = space*ratio
        if (gray[Math.round(cy-r)*width+Math.round(cx)] > 220 &&
            gray[Math.round(cy+r)*width+Math.round(cx)] > 220) continue
        let hits = 0
        for (const [cos,sin] of directions) {
          const px=Math.round(cx+r*cos), py=Math.round(cy+r*sin)
          const outside = gray[Math.round(cy+(r+space*.30)*sin)*width+Math.round(cx+(r+space*.30)*cos)]
          if (gray[py*width+px]<213 && outside-gray[py*width+px]>23) hits++
        }
        if (hits<19 || hits/24 < best) continue
        let left=width,right=0,top=cy+r,bottom=cy-r
        for(let py=Math.ceil(cy-r*.57);py<=cy+r*.57;py++) for(let px=Math.ceil(cx-r*.40);px<=cx+r*.40;px++) {
          if(gray[py*width+px] < 180) {left=Math.min(left,px);right=Math.max(right,px);top=Math.min(top,py);bottom=Math.max(bottom,py)}
        }
        const w=right-left+1,h=bottom-top+1
        if(h<r*.53 || w<=0 || w>h) continue
        const errors=samples.map(rows=>{
          let miss=0
          for(let ry=0;ry<rows.length;ry++) for(let rx=0;rx<rows[0].length;rx++){
            const px=left+Math.floor((rx+.5)*w/rows[0].length),py=top+Math.floor((ry+.5)*h/rows.length)
            miss+=Number((gray[py*width+px]<180)!==(rows[ry][rx]==='1'))
          }
          return miss/(rows.length*rows[0].length)+Math.abs(w/h-rows[0].length/rows.length)*.65
        })
        const error=Math.min(...errors)
        const score=hits/24-error*.12
        if(error<.50 && score>best){best=score;result=errors.indexOf(error)+1}
      }
    }
  }
  return result
}
