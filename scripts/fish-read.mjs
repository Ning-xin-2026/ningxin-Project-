import {execFile} from "node:child_process";
import {fileURLToPath} from "node:url";

const helper=fileURLToPath(new URL("./fish-query.py",import.meta.url));
export function fishRead(file,sql){
  return new Promise((resolve,reject)=>{
    const child=execFile("/usr/bin/python3",["-I",helper,file],{
      timeout:7000,killSignal:"SIGKILL",maxBuffer:256*1024,env:{LANG:"C.UTF-8"}
    },(error,result)=>{
      if(error)return reject(new Error("查询未通过"));
      try{resolve(JSON.parse(result))}catch{reject(new Error("结果格式错误"))}
    });
    child.stdin.on("error",reject);
    child.stdin.end(sql);
  });
}
