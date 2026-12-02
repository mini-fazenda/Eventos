/* Só interface social e rede. O jogo, personagem, cenário e câmera são desenhados pela engine da Vila da Colheita. */
(()=>{'use strict';
 let socket=null,origin='',endpoint='',uid='',room='',joined=false,paused=false,profile=null,attempt=0,reconnectTimer=0,lockedUntil=0;
 let moderator=false,muted=false;let recentSends=[],farmName='',typingTimer=0,typingActive=false;
 const names=new Map(),MAX_CHAT=75;
 const $=selector=>document.querySelector(selector);
 const notify=(type,extra={})=>{if(origin)window.parent.postMessage({type,...extra},origin)};
 function send(msg){if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify(msg))}
 function muteUI(value){muted=value===true;const b=$('#muteAll'),input=$('#message');b.hidden=!moderator;b.textContent=muted?'Desmutar todos':'Silenciar todos';input.disabled=muted&&!moderator;$('#chat button[type=submit]').disabled=input.disabled;input.placeholder=input.disabled?'Chat silenciado pela moderação':'Converse com os fazendeiros…';if(input.disabled){stopTyping();notify('mf-salon-chat-engaged',{active:false});}}
 $('#muteAll').onclick=()=>{if(joined&&moderator)send({t:'mute-all',muted:!muted});};
 function stopTyping(){clearTimeout(typingTimer);typingTimer=0;if(typingActive){typingActive=false;send({t:'typing',active:false})}}
  function markTyping(){if(!joined||paused||muted&&!moderator)return;typingActive=true;send({t:'typing',active:true});clearTimeout(typingTimer);typingTimer=setTimeout(stopTyping,1500)}
  function add(name,message,mod=false){
  const li=document.createElement('li'),bold=document.createElement('strong');
  if(mod)bold.style.color='#b17b10';bold.textContent=String(name||'Fazendeiro').slice(0,26)+': ';
  li.append(bold,document.createTextNode(String(message||'').slice(0,MAX_CHAT)));
  $('#messages').append(li);while($('#messages').children.length>35)$('#messages').firstElementChild.remove();
  $('#messages').scrollTop=$('#messages').scrollHeight;
 }
 function connect(ticket){
  if(!ticket||!endpoint||paused)return;
  const url=new URL(endpoint);
  url.searchParams.set('ticket',ticket);
  const ws=new WebSocket(url.href);socket=ws;
  ws.onopen=()=>{$('#connection').textContent='Conectado';attempt=0;send({t:'profile',appearance:profile});if(farmName)send({t:'name',name:farmName})};
  ws.onmessage=event=>{
   let message;try{message=JSON.parse(event.data)}catch{return}
   if(message.t==='welcome'){
    uid=message.uid;room=message.room;joined=true;moderator=message.moderator===true;muteUI(message.muted);recentSends=[];lockedUntil=0;names.clear();for(const p of message.players||[])names.set(p.uid,String(p.name||'Fazendeiro').slice(0,26));
    $('#room').textContent='Salão '+room+' • '+String(message.players.length+1)+' fazendeiros';
   }
   if(message.t==='sync'||message.t==='snapshot'){for(const p of message.players||[])names.set(p.uid,String(p.name||'Fazendeiro').slice(0,26))}
   if(message.t==='name'){
    names.set(message.uid,String(message.name||'Fazendeiro').slice(0,12));
    if(message.uid===uid)farmName=String(message.name||farmName).slice(0,12);
   }
   if(message.t==='chat'){
    if(message.name)names.set(message.uid,String(message.name).slice(0,12));
    add(message.name||names.get(message.uid)||(message.uid===uid?farmName:'Fazendeiro'),message.text,message.moderator===true);
   }
   if(message.t==='mute-all'){muteUI(message.muted);add('Sistema',muted?'Chat silenciado pela moderação.':'Chat liberado pela moderação.');}
   if(message.t==='chat-muted'){muteUI(true);}
   if(message.t==='chat-limit'){
    lockedUntil=Date.now()+Math.max(1,Number(message.seconds)||15)*1000;
    recentSends=[];add('Sistema','Chat temporariamente bloqueado por '+Math.ceil((lockedUntil-Date.now())/1000)+' segundos.');
   }
   if(message.t==='join'){names.set(message.uid,String(message.name||'Fazendeiro').slice(0,26));$('#room').textContent='Salão '+room+' • novos visitantes'}
   if(message.t==='leave')names.delete(message.uid);
   notify('mf-salon-state',{message});
  };
  ws.onclose=()=>{stopTyping();
   if(paused||socket!==ws)return;
   joined=false;$('#connection').textContent='Reconectando…';
   clearTimeout(reconnectTimer);
   reconnectTimer=setTimeout(()=>notify('mf-salon-renew'),Math.min(10000,750*2**Math.min(4,attempt++)));
  };
  ws.onerror=()=>{$('#connection').textContent='Conexão instável'};
 }
 window.addEventListener('message',event=>{
  if(event.source!==window.parent)return;
  if(!/^https:\/\/(mini-fazenda\.github\.io|viladacolheita\.ddns\.net)$/.test(event.origin)&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(event.origin))return;
  const d=event.data||{};
  if(d.type==='mf-salon-init'){
   origin=event.origin;endpoint=String(d.endpoint||'');profile=d.profile||null;farmName=String(d.name||farmName||'').trim().slice(0,12);
   if(socket&&socket.readyState!==WebSocket.CLOSED)socket.close();
   clearTimeout(reconnectTimer);connect(d.ticket);
  }else if(event.origin===origin&&d.type==='mf-salon-move'){
   send({t:'move',...d.position});
  }else if(event.origin===origin&&d.type==='mf-salon-action'){
   send({t:d.action,id:d.id});
  }else if(event.origin===origin&&d.type==='mf-salon-profile'){
   // Guarda o último visual também durante reconexões do WebSocket.
   profile=d.appearance||null;
   send({t:'profile',appearance:profile});
  }else if(event.origin===origin&&d.type==='mf-salon-name'){
   const name=String(d.name||'').trim().slice(0,12);
   if(name&&name!==farmName){farmName=name;send({t:'name',name})}
  }else if(event.origin===origin&&d.type==='mf-salon-request-sync'){
   send({t:'sync'});
  }else if(event.origin===origin&&d.type==='mf-salon-type'){
   const input=$('#message');if(!input)return;
   if(input.disabled)return;
   input.focus({preventScroll:true});
   const key=String(d.key||'');
   if(key==='Enter'){if(input.value.trim())$('#chat').requestSubmit();return}
   if(key==='Backspace')input.value=input.value.slice(0,-1);
   else if(key.length===1&&input.value.length<MAX_CHAT)input.value+=key;
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }else if(event.origin===origin&&d.type==='mf-salon-exit'){
   stopTyping();paused=true;clearTimeout(reconnectTimer);socket?.close();
  }
 });
 const messageInput=$('#message');messageInput.addEventListener('focus',()=>notify('mf-salon-chat-engaged',{active:true}));messageInput.addEventListener('input',()=>{markTyping();notify('mf-salon-chat-engaged',{active:true});});messageInput.addEventListener('blur',stopTyping);
 messageInput.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();messageInput.blur();notify('mf-salon-chat-engaged',{active:false});}});
  $('#chat').onsubmit=e=>{
  e.preventDefault();const input=$('#message'),msg=input.value.trim();if(!msg)return;
  if(muted&&!moderator)return;
  if(!joined){add('Sistema','Reconectando ao servidor…');return}
  const now=Date.now();
  if(now<lockedUntil){add('Sistema','Aguarde '+Math.ceil((lockedUntil-now)/1000)+' segundos para conversar novamente.');return}
  // O servidor é a autoridade do flood. Quatro envios sem pausa de 2 s
  // causam bloqueio, independentemente da aba ou reconexão.
  stopTyping();send({t:'chat',text:msg.slice(0,MAX_CHAT)});input.value='';notify('mf-salon-chat-engaged',{active:false});
 };
 $('#hide').onclick=()=>{
  const list=$('#messages'),hidden=!list.hidden;
  list.hidden=hidden;
  $('#hide').textContent=hidden?'Mostrar chat':'Ocultar chat';
  notify('mf-salon-chat-size',{minimized:hidden});
 };
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&joined)send({t:'sync'})});
 window.addEventListener('focus',()=>{if(joined)send({t:'sync'})});
 setInterval(()=>{if(!paused)send({t:'ping'})},20000);
 window.addEventListener('pagehide',()=>{stopTyping();paused=true;socket?.close()});
 if(window.parent!==window)window.parent.postMessage({type:'mf-salon-ready'},'*');
})();
