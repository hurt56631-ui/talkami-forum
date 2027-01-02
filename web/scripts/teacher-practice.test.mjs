import test from "node:test"
import assert from "node:assert/strict"
import {coaching,compareWords,levels,roles,scenes} from "../components/teacher-practice.ts"

test("transcript comparison ignores punctuation and isolates insertions, omissions and substitutions",()=>{
 assert.equal(compareWords("你 好。","你好！").same,true)
 assert.deepEqual(compareWords("我要去上班","我去上班"),{same:false,expected:"要",actual:""})
 assert.deepEqual(compareWords("你好","你们好"),{same:false,expected:"",actual:"们"})
 assert.deepEqual(compareWords("买菜","卖菜"),{same:false,expected:"买",actual:"卖"})
 assert.equal(compareWords("你好","").same,false)
})
test("all coaching combinations preserve role, scene, level and text-only limits",()=>{
 for(const [level,l] of levels.entries())for(const [role,r] of roles.entries())for(const [scene,s] of scenes.entries()){
 const prompt=coaching({role,level,scene})
 for(const instruction of [l[2],r[2],s[2],"不能评判发音"])assert.ok(prompt.includes(instruction))
 }
})
