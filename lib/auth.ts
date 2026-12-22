import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { AppError, ensure, object } from './service';
import { pool } from './db';
import { passwordMatches } from './password';
import * as repo from './repository';
import type { User } from './types';
const cookie='ordertrack_session';
function secret(){
 const path=resolve(process.env.ORDERTRACK_SESSION_KEY_FILE||'.ordertrack/session.key');mkdirSync(dirname(path),{recursive:true});
 if(!existsSync(path)){try{writeFileSync(path,randomBytes(32),{flag:'wx',mode:0o600})}catch(e){if(!existsSync(path))throw e}}
 return readFileSync(path);
}
function sign(payload:string){return createHmac('sha256',secret()).update(payload).digest('hex')}
export function sessionCookie(user:User){const payload=Buffer.from(JSON.stringify({id:user.id,exp:Date.now()+8*3600_000})).toString('base64url');return `${cookie}=${payload}.${sign(payload)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${process.env.COOKIE_SECURE==='1'?'; Secure':''}`}
export function clearCookie(){return `${cookie}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`}
export async function authenticate(request:Request):Promise<User> {
 const value=request.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(`${cookie}=`))?.slice(cookie.length+1);
 ensure(value,401,'Войдите в систему.');const [payload,mac]=value.split('.');ensure(payload&&mac&&/^[a-f0-9]{64}$/.test(mac),401,'Сеанс недействителен.');
 const expected=Buffer.from(sign(payload),'hex'),actual=Buffer.from(mac,'hex');ensure(actual.length===expected.length&&timingSafeEqual(actual,expected),401,'Сеанс недействителен.');
 let session:{id:number;exp:number};try{session=JSON.parse(Buffer.from(payload,'base64url').toString())}catch{throw new AppError(401,'Сеанс недействителен.')}
 ensure(typeof session.exp==='number'&&session.exp>Date.now()&&Number.isSafeInteger(session.id),401,'Сеанс истёк.');const user=await repo.userById(pool(),session.id);ensure(user,401,'Учётная запись недоступна.');return user;
}
export async function login(body:unknown){const b=object(body);ensure(typeof b.login==='string'&&typeof b.password==='string'&&b.login.length<=100&&b.password.length<=200,400,'Укажите логин и пароль.');const row=await repo.credentials(pool(),b.login.trim());ensure(row&&passwordMatches(b.password,row.password_hash),401,'Неверный логин или пароль.');return repo.mapUser(row)}
