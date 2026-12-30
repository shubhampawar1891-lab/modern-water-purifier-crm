export function tokensFromTsv(tsv,width,height){
 const factor=595/width;
 return String(tsv||'').split(/\r?\n/).slice(1).map(line=>line.split('\t')).filter(c=>c[0]==='5'&&c.length>=12&&c[11].trim()).map(c=>({str:c.slice(11).join('\t').trim(),width:Number(c[8])*factor,transform:[1,0,0,1,Number(c[6])*factor,(height-Number(c[7])-Number(c[9]))*factor]}));
}
