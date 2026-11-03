const { issueLease } = require('../server/core/lease');
const { authorized } = require('../server/core/api-auth');
const { allow } = require('../server/core/rate-limit');
function okOrigin(req){const origin=req.headers.origin;if(!origin)return true;try{const u=new URL(origin);return process.env.PUBLIC_ORIGIN?origin===process.env.PUBLIC_ORIGIN:u.protocol==='https:'&&u.host===req.headers.host}catch{return false}}
function send(res,status,body){res.status(status).setHeader('Content-Type','application/json; charset=utf-8').setHeader('Cache-Control','no-store').send(body)}
module.exports=function handler(req,res){if(req.method==='OPTIONS')return res.status(204).end();if(req.method!=='POST')return send(res,405,{error:'POST required.'});if(!okOrigin(req))return send(res,403,{error:'Origin rejected.'});if(!authorized(req))return send(res,401,{error:'Unauthorized.'});if(!allow(req))return send(res,429,{error:'Rate limit exceeded.'});try{return send(res,200,issueLease(typeof req.body==='object'?req.body:JSON.parse(req.body||'{}')))}catch(error){return send(res,400,{error:process.env.NODE_ENV==='production'?'Lease request rejected.':error.message})}}
