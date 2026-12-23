import test from "node:test";
import assert from "node:assert/strict";
import {createCategoryField} from "../public/src/category-field.js";
import {parseCategories} from "../public/src/categories.js";
const doc={createElement(tag){return {tag,children:[],attrs:{},events:{},append(...children){this.children.push(...children);},setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,v){this.events[k]=v;},focus(){this.focused=true;}};}};
test("categories field edits comma-separated text, saves normalized categories and preserves drafts",async()=>{
 const record={id:"r",title:"Story",categories:["Family"]},drafts=new Map();
 const create=()=>createCategoryField(record,{doc,drafts,save:async text=>parseCategories(text)});
 let root=create(),[,preview,editor,status]=root.children,[input,controls]=editor.children,[save,cancel]=controls.children;
 assert.equal(preview.children[0].textContent,"Family");preview.events.click();assert.equal(input.focused,true);
 input.value="Family, Greetings, family";input.events.input();root=create();[,preview,editor,status]=root.children;[input,controls]=editor.children;[save,cancel]=controls.children;
 assert.equal(input.value,"Family, Greetings, family");await save.events.click();
 assert.equal(preview.children[0].textContent,"Family, Greetings");assert.equal(drafts.has("r"),false);
 preview.events.click();input.value="Other";input.events.input();cancel.events.click();assert.equal(preview.children[0].textContent,"Family, Greetings");
});
