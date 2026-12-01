import test from 'node:test';
import assert from 'node:assert/strict';
import {entityProjectSummaries} from '../../server/publishedProjects';

test('index strips all details and resolves access without widening the entity project list',()=>{
 const index={items:['locked','shared','followed'].map(id=>({id,name:id,reference:'R',phase:'PRIVATE',objects:[{amount:999}],participants:['PRIVATE'],access:'followers'}))};
 const result=entityProjectSummaries(index,new Set(['shared']),new Set(['followed','other-entity-project']));
 assert.deepEqual(result,index.items.map(({id,name,reference})=>({id,name,reference,access:id==='shared'?'contacts':id==='followed'?'followers':'restricted'})));
 assert.equal(JSON.stringify(result).includes('PRIVATE'),false);
});
