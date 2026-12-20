module.exports=()=>{
 const name=process.env.CUSTOMER_APP_NAME;
 const id=process.env.CUSTOMER_APP_ID;
 const url=process.env.EXPO_PUBLIC_STORE_ORIGIN;
 if(!name||!id||!/^([a-z][a-z0-9]*\.)+[a-z][a-z0-9]*$/.test(id)||!url)throw Error('Customer app name, identifier and HTTPS store origin required');
 const u=new URL(url);
 if(u.protocol!=='https:'||u.origin!==url||u.username||u.password)throw Error('Customer HTTPS origin required (no trailing slash)');
 return {name,slug:'independent-store',version:'0.1.0',orientation:'portrait',ios:{bundleIdentifier:id,supportsTablet:true},android:{package:id},plugins:[]};
};
