export interface Point {x:number;z:number}
export interface Road {id:string;radius:number;points:Point[]}
export type Mode='2v2'|'3v3';
export interface Arena {mode:Mode;label:string;bounds:Point;cores:(Point&{id:string;team:number})[];spawns:(Point&{team:number})[];towers:(Point&{team:number})[];camps:(Point&{id:string})[];bushes:(Point&{id:string;radius:number})[];pads:(Point&{radius:number})[];routes:Road[];lanes:Point[][]}
export function getArena(mode?:Mode):Arena;
export function isWalkable(a:Arena,x:number,z:number,radius?:number):boolean;
export function clearance(a:Arena,x:number,z:number):number;
export function canTraverse(a:Arena,start:Point,end:Point,radius?:number):boolean;
export function routePath(a:Arena,start:Point,end:Point,radius?:number):Point[];
export function brushAt(a:Arena,x:number,z:number):string|null;
