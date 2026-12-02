import test from 'node:test';
import assert from 'node:assert/strict';
import {entityProjectSummaries,projectPortfolioSummaries} from '../../server/publishedProjects';

test('index strips all details and resolves access without widening the entity project list',()=>{
 const index={items:['locked','shared','followed'].map(id=>({id,name:id,reference:'R',phase:'PRIVATE',objects:[{amount:999}],participants:['PRIVATE'],access:'followers'}))};
 const result=entityProjectSummaries(index,new Set(['shared']),new Set(['followed','other-entity-project']));
 assert.deepEqual(result,index.items.map(({id,name,reference})=>({id,name,reference,access:id==='shared'?'contacts':id==='followed'?'followers':'restricted'})));
 assert.equal(JSON.stringify(result).includes('PRIVATE'),false);
});


test('portfolio unites entity visibility with followed works and discards private fields',()=>{
 const index={items:[{id:'shared',name:'Obra A',reference:'1',objects:['PRIVATE']},{id:'shared',name:'Obra A',reference:'1'},{id:'locked',name:'Obra B',reference:'2'}]};
 const followed=[{id:'shared',name:'Obra A',amount:999},{id:'outside',name:'Obra C',participants:['PRIVATE']}];
 assert.deepEqual(projectPortfolioSummaries(index,new Set(['shared','not-indexed']),followed),[
  {id:'shared',name:'Obra A',reference:'1',access:'followers'},
  {id:'locked',name:'Obra B',reference:'2',access:'restricted'},
  {id:'outside',name:'Obra C',reference:'',access:'followers'},
 ]);
});
