import catalog from './manga-catalog.json';
import type {State,Product} from './pos';
export function initialMangaState():State{return {products:structuredClone(catalog) as Product[],sales:[],shifts:[],movements:[],orders:[],audit:[],processed:{},purchases:[]};}
