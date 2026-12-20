import React,{useCallback,useEffect,useState} from 'react';
import {ActivityIndicator,FlatList,Image,Linking,Pressable,SafeAreaView,StatusBar,StyleSheet,Text,View} from 'react-native';
import {endpoint,catalogResult,productUrl} from './catalog.cjs';

const origin=process.env.EXPO_PUBLIC_STORE_ORIGIN;
export default function App(){
 const [lang,setLang]=useState('de'), [data,setData]=useState(null), [loading,setLoading]=useState(true), [failed,setFailed]=useState(false);
 const en=lang==='en', t=(a,b)=>en?a:b;
 const load=useCallback(async(signal)=>{
 setLoading(true);setFailed(false);
 try{
  const r=await fetch(endpoint(origin),{signal});
  if(!r.ok)throw Error('Unavailable');
  const catalog=catalogResult(await r.json());
  if(!signal?.aborted)setData(catalog);
 }catch{if(!signal?.aborted)setFailed(true);}
 finally{if(!signal?.aborted)setLoading(false);}
 },[]);
 useEffect(()=>{const c=new AbortController();load(c.signal);return()=>c.abort();},[load]);
 const openStore=async()=>{try{endpoint(origin);await Linking.openURL(origin+'/?lang='+lang);}catch{setFailed(true);}};
 const openProduct=async id=>{try{await Linking.openURL(productUrl(origin,id,lang));}catch{setFailed(true);}};
 const button=(label,action,selected=false)=><Pressable accessibilityRole="button" accessibilityState={{selected}} onPress={action} style={[styles.button,selected&&styles.selected]}><Text style={selected?styles.selectedText:styles.buttonText}>{label}</Text></Pressable>;
 return <SafeAreaView style={styles.safe}><StatusBar barStyle="dark-content"/><View style={styles.header}><Text accessibilityRole="header" style={styles.brand}>{data?.name||t('Store','Shop')}</Text><View style={styles.languages}>{button('DE',()=>setLang('de'),!en)}{button('EN',()=>setLang('en'),en)}</View></View>
 <FlatList data={data?.products||[]} keyExtractor={p=>p.id} contentContainerStyle={styles.main} refreshing={loading} onRefresh={()=>load()} ListHeaderComponent={<><Text accessibilityRole="header" style={styles.heading}>{t('Collection','Kollektion')}</Text>{failed&&<View><Text style={styles.notice}>{t('Catalog unavailable.','Katalog momentan nicht verfügbar.')}</Text>{button(t('Try again','Erneut versuchen'),()=>load())}</View>}{loading&&!data&&<ActivityIndicator color="#293b31"/>}</>} ListEmptyComponent={!loading&&!failed?<Text style={styles.notice}>{t('Collection coming soon.','Kollektion folgt.')}</Text>:null} renderItem={({item:p})=><View style={styles.card}>{p.images[0]&&<Image style={styles.photo} source={{uri:p.images[0].url}} accessibilityLabel={(en?p.images[0].alt_en:p.images[0].alt_de)||(en?p.title_en:p.title_de)}/>}<Text style={styles.title}>{en?p.title_en:p.title_de}</Text><Text style={styles.copy}>{en?p.description_en:p.description_de}</Text><Text style={styles.price}>{new Intl.NumberFormat(en?'en-IE':'de-DE',{style:'currency',currency:'EUR'}).format(p.price_cents/100)}</Text><Text style={styles.copy}>{p.sizes.join(' · ')}</Text>{button(t('View in web store','Im Webshop ansehen'),()=>openProduct(p.id))}</View>} ListFooterComponent={<View style={styles.footer}>{button(t('Open official web store','Offiziellen Webshop öffnen'),openStore)}<Text style={styles.notice}>{t('Catalog preview; commercial checkout is not enabled in this app.','Katalogvorschau; kommerzieller Kauf ist in dieser App nicht aktiviert.')}</Text></View>}/>
 </SafeAreaView>;
}
const styles=StyleSheet.create({safe:{flex:1,backgroundColor:'#f8f5ef'},header:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',padding:16,borderBottomWidth:1,borderColor:'#d9d3c9'},brand:{fontSize:18,fontWeight:'700',color:'#25231f',flex:1},languages:{flexDirection:'row',gap:8},button:{padding:12,borderRadius:5,borderWidth:1,borderColor:'#293b31'},selected:{backgroundColor:'#293b31'},selectedText:{color:'#fff',fontWeight:'600'},buttonText:{color:'#293b31',fontWeight:'600'},main:{padding:20,gap:22},heading:{fontSize:42,fontWeight:'300',color:'#25231f',marginBottom:16},card:{marginBottom:20},photo:{width:'100%',aspectRatio:3/4,backgroundColor:'#e9e4db',resizeMode:'contain'},title:{fontSize:23,fontWeight:'500',marginVertical:12,color:'#25231f'},copy:{fontSize:16,lineHeight:23,color:'#49453e'},price:{fontSize:19,fontWeight:'600',marginVertical:8,color:'#25231f'},notice:{fontSize:15,lineHeight:22,color:'#49453e',marginVertical:10},footer:{marginVertical:20}});
