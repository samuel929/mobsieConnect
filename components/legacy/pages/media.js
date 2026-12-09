/* Mobsie Connect — Media: Gallery albums + Media Library */
window.Pages=window.Pages||{};
(function(){
  const esc=UI.esc, F=DB.fmtN;
  let galleryFilter='All';
  const galleryCategories=['All','Classroom','Events','Sports'];

  function albumCategory(album){
    const raw=String(album?.category||album?.albumCategory||'').trim().toLowerCase();
    if(/sport|pool|swim/.test(raw))return 'Sports';
    if(/class|classroom|lesson|chess/.test(raw))return 'Classroom';
    if(/event/.test(raw))return 'Events';
    const searchable=String(album?.name||'').toLowerCase();
    if(/sport|pool|swim/.test(searchable))return 'Sports';
    if(/class|classroom|lesson|chess/.test(searchable))return 'Classroom';
    return 'Events';
  }

  function albumPhotos(album){
    const images=Array.isArray(album?.images)?album.images.filter(image=>image&&(image.url||image.imageUrl)):[];
    if(images.length)return images.map(image=>({url:image.url||image.imageUrl,publicId:image.publicId||''}));
    return album?.imageUrl?[{url:album.imageUrl,publicId:album.publicId||''}]:[];
  }
  function syncAlbum(album,images){
    album.images=images;
    album.count=images.length;
    album.imageUrl=images[0]?.url||'';
    album.publicId=images[0]?.publicId||'';
  }
  function imageExtension(url,mimeType=''){
    const fromMime={'image/jpeg':'jpg','image/jpg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'}[mimeType.toLowerCase()];
    if(fromMime)return fromMime;
    try{
      const match=new URL(url,window.location.href).pathname.match(/\.([a-z0-9]{2,5})$/i);
      if(match&&['jpg','jpeg','png','webp','gif'].includes(match[1].toLowerCase()))return match[1].toLowerCase()==='jpeg'?'jpg':match[1].toLowerCase();
    }catch(_error){}
    return 'jpg';
  }
  async function downloadGalleryImage(photo,albumName,index=0){
    const safeName=String(albumName||'gallery-image').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').toLowerCase()||'gallery-image';
    try{
      const response=await fetch(photo.url,{credentials:'omit'});
      if(!response.ok)throw new Error('Image request failed');
      const blob=await response.blob();
      if(!blob.type.startsWith('image/'))throw new Error('The gallery file is not an image');
      const objectUrl=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=objectUrl;
      link.download=`${safeName}-${index+1}.${imageExtension(photo.url,blob.type)}`;
      document.body.appendChild(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
    }catch(error){
      // Older externally hosted images may not permit cross-origin blob reads.
      // Open the actual image rather than falling back to a CSV manifest.
      const link=document.createElement('a');
      link.href=photo.url;
      link.target='_blank';
      link.rel='noopener';
      link.download=`${safeName}-${index+1}.${imageExtension(photo.url)}`;
      document.body.appendChild(link);link.click();link.remove();
      UI.toast('The image was opened for download');
    }
  }

  function openGalleryLightbox(photos,startIndex,albumName){
    if(!photos.length)return;
    let index=Math.max(0,Math.min(startIndex,photos.length-1));
    let touchStartX=null;
    const previousOverflow=document.body.style.overflow;
    const viewer=document.createElement('div');
    viewer.className='gallery-lightbox';
    viewer.setAttribute('role','dialog');
    viewer.setAttribute('aria-modal','true');
    viewer.setAttribute('aria-label',`${albumName} image viewer`);
    viewer.innerHTML=`
      <div class="gallery-lightbox__top">
        <div class="gallery-lightbox__title">${esc(albumName)}</div>
        <button type="button" class="gallery-lightbox__close" aria-label="Close image viewer">${MCIcon('x')}</button>
      </div>
      <button type="button" class="gallery-lightbox__nav gallery-lightbox__prev" aria-label="Previous image">‹</button>
      <div class="gallery-lightbox__stage">
        <img class="gallery-lightbox__image" alt="">
      </div>
      <button type="button" class="gallery-lightbox__nav gallery-lightbox__next" aria-label="Next image">›</button>
      <div class="gallery-lightbox__counter" aria-live="polite"></div>`;
    const image=viewer.querySelector('.gallery-lightbox__image');
    const counter=viewer.querySelector('.gallery-lightbox__counter');
    const previous=viewer.querySelector('.gallery-lightbox__prev');
    const next=viewer.querySelector('.gallery-lightbox__next');
    const render=()=>{
      image.classList.remove('is-zoomed');
      image.src=photos[index].url;
      image.alt=`${albumName} photo ${index+1} of ${photos.length}`;
      counter.textContent=`${index+1} / ${photos.length}`;
      previous.hidden=photos.length<2;
      next.hidden=photos.length<2;
    };
    const move=direction=>{
      index=(index+direction+photos.length)%photos.length;
      render();
    };
    const close=()=>{
      document.removeEventListener('keydown',onKeyDown);
      document.body.style.overflow=previousOverflow;
      viewer.remove();
    };
    const onKeyDown=event=>{
      if(event.key==='Escape')close();
      if(event.key==='ArrowLeft')move(-1);
      if(event.key==='ArrowRight')move(1);
    };
    viewer.querySelector('.gallery-lightbox__close').addEventListener('click',close);
    previous.addEventListener('click',()=>move(-1));
    next.addEventListener('click',()=>move(1));
    image.addEventListener('click',()=>image.classList.toggle('is-zoomed'));
    viewer.addEventListener('click',event=>{if(event.target===viewer)close();});
    viewer.addEventListener('touchstart',event=>{touchStartX=event.changedTouches[0]?.clientX??null;},{passive:true});
    viewer.addEventListener('touchend',event=>{
      if(touchStartX===null)return;
      const distance=(event.changedTouches[0]?.clientX??touchStartX)-touchStartX;
      touchStartX=null;
      if(Math.abs(distance)>55)move(distance>0?-1:1);
    },{passive:true});
    document.addEventListener('keydown',onKeyDown);
    document.body.style.overflow='hidden';
    document.body.appendChild(viewer);
    render();
    viewer.querySelector('.gallery-lightbox__close').focus();
  }

  // Decorative album art — layered SVG, no external images
  function albumArt(a,seed){
    const cover=albumPhotos(a)[0]?.url;
    if(cover) return `<img class="g-art" src="${esc(cover)}" alt="${esc(a.name)}" style="width:100%;height:100%;display:block;object-fit:cover">`;
    return `<svg class="g-art" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice">
      <defs><linearGradient id="ga${seed}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${a.hue2}"/><stop offset="1" stop-color="${a.hue1}"/></linearGradient></defs>
      <rect width="400" height="300" fill="url(#ga${seed})"/>
      <circle cx="${60+seed*37%280}" cy="${40+seed*53%180}" r="60" fill="#fff" opacity=".14"/>
      <circle cx="${300-seed*29%200}" cy="${210-seed*41%120}" r="90" fill="#fff" opacity=".10"/>
      <circle cx="${180+seed*17%160}" cy="${150+seed*23%100}" r="34" fill="#fff" opacity=".18"/>
      <path d="M0 240 Q100 ${200+seed*13%50} 200 235 T400 225 V300 H0 Z" fill="#fff" opacity=".16"/>
    </svg>`;
  }

  Pages.gallery={
    render(){
      const b=App.branchObj();
      const liveAlbums=(DB.albums||[]).filter(album=>album&&albumPhotos(album).length);
      const campusRows=b?liveAlbums.filter(a=>a.branch===b.name||a.branch==='All campuses'):liveAlbums;
      const rows=galleryFilter==='All'?campusRows:campusRows.filter(album=>albumCategory(album)===galleryFilter);
      const totalPhotos=liveAlbums.reduce((total,album)=>total+albumPhotos(album).length,0);
      const campusCount=new Set(liveAlbums.map(album=>album.branch).filter(Boolean)).size;
      return `
        ${UI.pageHead('Gallery','Class and event photo albums — parents only ever see their own child\'s classes.',
          `<button class="btn btn-primary" id="upAlbum">${MCIcon('upload')} Upload Album</button>`)}
        <div class="grid cards-2" style="margin-bottom:20px">
          ${UI.statCard({icon:'gallery',tint:'t-orange',label:'Uploaded Photos',value:F(totalPhotos),deltaHtml:`<span class="delta flat">stored gallery uploads</span>`})}
          ${UI.statCard({icon:'media',tint:'t-purple',label:'Albums',value:F(liveAlbums.length),deltaHtml:`<span class="delta flat">across ${F(campusCount)} ${campusCount===1?'campus':'campuses'}</span>`})}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:12px;margin:0 0 20px" role="tablist" aria-label="Filter gallery albums">
          ${galleryCategories.map(category=>`<button type="button" class="btn ${galleryFilter===category?'btn-primary':'btn-ghost'}" data-gallery-filter="${category}" role="tab" aria-selected="${galleryFilter===category}" style="border-radius:999px;min-width:110px">${category}</button>`).join('')}
        </div>
        <div class="gallery-grid">${rows.map(a=>{const i=DB.albums.indexOf(a);return `
          <div class="g-item" data-album="${i}">
            ${albumArt(a,i+3)}
            <div class="g-actions" aria-label="Album actions">
              <button type="button" class="g-action" data-picture-edit="${i}" title="Edit album">${MCIcon('edit')}<span>Edit</span></button>
              <button type="button" class="g-action" data-picture-rename="${i}" title="Rename album">${MCIcon('file')}<span>Rename</span></button>
              <button type="button" class="g-action danger" data-picture-delete="${i}" title="Delete album">${MCIcon('trash')}<span>Delete</span></button>
            </div>
            <div class="g-cap"><div class="g-nm">${esc(a.name)}</div>
            <div class="g-sub">${esc(a.branch)} · ${albumPhotos(a).length} ${albumPhotos(a).length===1?'photo':'photos'} · ${a.date}</div></div>
          </div>`;}).join('')}
        </div>`;
    },
    mount(root){
      const savePictureChange=(message)=>{
        DB.save();
        UI.toast(message);
        App.refresh();
      };
      const fileToDataUrl=(file)=>new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(new Error('The selected picture could not be read.'));
        reader.readAsDataURL(file);
      });

      root.querySelectorAll('[data-gallery-filter]').forEach(button=>button.addEventListener('click',()=>{
        galleryFilter=button.dataset.galleryFilter||'All';
        App.refresh();
      }));

      root.querySelectorAll('[data-picture-edit]').forEach(button=>button.addEventListener('click',(event)=>{
        event.stopPropagation();
        const index=Number(button.dataset.pictureEdit);
        const picture=DB.albums[index];
        if(!picture)return;
        UI.modal({
          title:'Edit Album',
          body:`<div class="field"><label>Album title</label><input type="text" data-f="name" value="${esc(picture.name)}"></div>
            <div class="form-row">
              <div class="field"><label>Campus</label><select data-f="branch"><option${picture.branch==='All campuses'?' selected':''}>All campuses</option>${DB.liveBranches().map(branch=>`<option${branch.name===picture.branch?' selected':''}>${esc(branch.name)}</option>`).join('')}</select></div>
              <div class="field"><label>Category</label><select data-f="category">${galleryCategories.slice(1).map(category=>`<option${albumCategory(picture)===category?' selected':''}>${category}</option>`).join('')}</select></div>
            </div>
            <div class="field"><label>Photos</label><input type="text" value="${albumPhotos(picture).length} uploaded" readonly></div>
            <div class="field"><label>Uploaded date</label><input type="text" data-f="date" value="${esc(picture.date||'')}" placeholder="e.g. 22 Oct 2026"></div>
            <div class="field"><label>Add photos <span class="muted">(optional)</span></label><label class="file-picker">${MCIcon('upload')}<strong>Choose one or more photos</strong><span data-edit-file-name>PNG, JPG or WebP, up to 8 MB each</span><input type="file" data-edit-image multiple accept="image/png,image/jpeg,image/webp"></label></div>`,
          foot:`<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" data-s>Save changes</button>`,
          mount(modal,close){
            modal.querySelector('[data-x]').addEventListener('click',close);
            const imageInput=modal.querySelector('[data-edit-image]');
            imageInput.addEventListener('change',()=>{const count=imageInput.files.length;modal.querySelector('[data-edit-file-name]').textContent=count?`${count} ${count===1?'photo':'photos'} selected`:'PNG, JPG or WebP, up to 8 MB each';});
            modal.querySelector('[data-s]').addEventListener('click',async()=>{
              const values=UI.formVals(modal);
              const additions=Array.from(imageInput.files||[]);
              if(!values.name.trim()){UI.toast('Album title is required','alert');return;}
              if(additions.some(file=>file.size>8*1024*1024)){UI.toast('Each gallery photo must be smaller than 8 MB','alert');return;}
              const saveButton=modal.querySelector('[data-s]');
              saveButton.disabled=true;
              saveButton.textContent='Saving…';
              try{
                const uploaded=[];
                for(const file of additions){
                  const result=await MobsieApi.mutate('/api/uploads',{method:'POST',body:JSON.stringify({fileData:await fileToDataUrl(file),originalName:file.name,purpose:'gallery'})});
                  uploaded.push({url:result.data.url,publicId:result.data.publicId});
                }
                Object.assign(picture,{
                  name:values.name.trim(),branch:values.branch,
                  date:values.date.trim(),category:values.category,
                });
                syncAlbum(picture,[...albumPhotos(picture),...uploaded]);
                DB.log('Edited gallery album',picture.name+' — '+picture.branch,'ok');
                close();
                savePictureChange('Album changes saved');
              }catch(error){
                saveButton.disabled=false;
                saveButton.textContent='Save changes';
                UI.toast(error.message||'Picture could not be updated','alert');
              }
            });
          }
        });
      }));

      root.querySelectorAll('[data-picture-rename]').forEach(button=>button.addEventListener('click',(event)=>{
        event.stopPropagation();
        const index=Number(button.dataset.pictureRename);
        const picture=DB.albums[index];
        if(!picture)return;
        UI.modal({
          title:'Rename Album',
          body:`<div class="field"><label>New album name</label><input type="text" data-f="name" value="${esc(picture.name)}" autofocus></div>`,
          foot:`<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" data-s>Rename</button>`,
          mount(modal,close){
            modal.querySelector('[data-x]').addEventListener('click',close);
            modal.querySelector('[data-s]').addEventListener('click',()=>{
              const name=String(UI.formVals(modal).name||'').trim();
              if(!name){UI.toast('Enter an album name','alert');return;}
              const previousName=picture.name;
              picture.name=name;
              DB.log('Renamed gallery album',previousName+' → '+name,'ok');
              close();
              savePictureChange('Album renamed');
            });
          }
        });
      }));

      root.querySelectorAll('[data-picture-delete]').forEach(button=>button.addEventListener('click',(event)=>{
        event.stopPropagation();
        const index=Number(button.dataset.pictureDelete);
        const picture=DB.albums[index];
        if(!picture)return;
        UI.modal({
          title:'Delete Album',
          body:`<p>Delete the <strong>${esc(picture.name)}</strong> album and all ${albumPhotos(picture).length} photos?</p><p class="small muted">Parents will no longer be able to view this album. This action cannot be undone.</p>`,
          foot:`<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-danger" data-s>${MCIcon('trash')} Delete album</button>`,
          mount(modal,close){
            modal.querySelector('[data-x]').addEventListener('click',close);
            modal.querySelector('[data-s]').addEventListener('click',()=>{
              const removed=DB.albums.splice(index,1)[0];
              DB.log('Deleted gallery album',removed.name+' — '+removed.branch,'warn');
              close();
              savePictureChange('Album deleted');
            });
          }
        });
      }));

      root.querySelectorAll('[data-album]').forEach(el=>el.addEventListener('click',(event)=>{
        if(event.target.closest('.g-actions'))return;
        const a=DB.albums[+el.dataset.album];
        const photos=albumPhotos(a);
        UI.drawer({
          title:a.name,
          body:`
            <div style="border-radius:16px;overflow:hidden;position:relative;aspect-ratio:16/9;margin-bottom:18px">${albumArt(a,+el.dataset.album+3)}</div>
            ${UI.dl([['School',esc(a.school)],['Branch',esc(a.branch)],['Photos',String(photos.length)],['Uploaded',esc(a.date)],['Visibility','Parents of tagged classes'],['Approved by','Branch principal']])}
            <div class="divider"></div>
            <div class="grid cards-3" style="gap:8px">${photos.map((photo,i)=>`
              <div class="gallery-detail-photo-wrap">
                <button type="button" class="gallery-detail-photo" data-album-photo-view="${i}" aria-label="View photo ${i+1} full screen">
                  <img src="${esc(photo.url)}" alt="${esc(a.name)} photo ${i+1}">
                </button>
                <button type="button" class="icon-btn" data-album-photo-delete="${i}" aria-label="Delete photo ${i+1}" title="Delete this image" style="position:absolute;right:8px;top:8px;background:rgba(17,24,39,.82);color:#fff;border-color:rgba(255,255,255,.3)">${MCIcon('trash')}</button>
              </div>`).join('')}</div>`,
          foot:`<button class="btn btn-ghost" id="albDl">${MCIcon('download')} Download</button>
                <button class="btn btn-primary" id="albShare">${MCIcon('campaigns')} Share to Parents</button>`,
          mount(r,close){
            r.querySelectorAll('[data-album-photo-view]').forEach(button=>button.addEventListener('click',()=>{
              openGalleryLightbox(photos,Number(button.dataset.albumPhotoView),a.name);
            }));
            r.querySelectorAll('[data-album-photo-delete]').forEach(button=>button.addEventListener('click',()=>{
              const photoIndex=Number(button.dataset.albumPhotoDelete);
              const photo=albumPhotos(a)[photoIndex];
              if(!photo)return;
              UI.modal({
                title:'Delete Image',
                body:`<p>Delete this image from <strong>${esc(a.name)}</strong>?</p><p class="small muted">Parents will no longer see this image. This action cannot be undone.</p>`,
                foot:`<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-danger" data-s>${MCIcon('trash')} Delete image</button>`,
                mount(modal,closeConfirm){
                  modal.querySelector('[data-x]').addEventListener('click',closeConfirm);
                  modal.querySelector('[data-s]').addEventListener('click',async()=>{
                    const deleteButton=modal.querySelector('[data-s]');
                    deleteButton.disabled=true;
                    deleteButton.textContent='Deleting…';
                    try{
                      if(photo.publicId)await MobsieApi.mutate('/api/uploads',{method:'DELETE',body:JSON.stringify({publicId:photo.publicId})});
                      const remaining=albumPhotos(a).filter((_,index)=>index!==photoIndex);
                      if(remaining.length){
                        syncAlbum(a,remaining);
                        DB.log('Deleted gallery image',a.name+' — '+a.branch,'warn');
                      }else{
                        const albumIndex=DB.albums.indexOf(a);
                        if(albumIndex>=0)DB.albums.splice(albumIndex,1);
                        DB.log('Deleted empty gallery album',a.name+' — '+a.branch,'warn');
                      }
                      DB.save();
                      closeConfirm();close();
                      UI.toast(remaining.length?'Image deleted':'Image deleted and empty album removed');
                      App.refresh();
                    }catch(error){
                      deleteButton.disabled=false;
                      deleteButton.textContent='Delete image';
                      UI.toast(error.message||'Image could not be deleted','alert');
                    }
                  });
                }
              });
            }));
            r.querySelector('#albDl').addEventListener('click',async()=>{
              const photo=albumPhotos(a)[0];
              if(!photo){UI.toast('This album does not contain an image','alert');return;}
              const downloadButton=r.querySelector('#albDl');
              downloadButton.disabled=true;
              try{
                await downloadGalleryImage(photo,a.name,0);
                UI.toast('Image downloaded');
              }finally{
                downloadButton.disabled=false;
              }
            });
            r.querySelector('#albShare').addEventListener('click',()=>{
              const audienceSize=a.branch==='All campuses'
                ?DB.liveBranches().reduce((total,branch)=>total+(Number(branch.students)||0),0)
                :(DB.branches.find(x=>x.name===a.branch)||{students:180}).students;
              DB.pushLog.unshift({title:'New gallery album: '+a.name+' 📸',audience:a.branch,time:'Just now',
                delivered:Math.round(audienceSize*0.78),
                opened:0,status:'Delivered'});
              DB.log('Shared album',a.name+' — '+a.branch,'ok');
              close();UI.toast('Album shared — parents got a push notification');App.refresh();
            });
          }
        });
      }));
      root.querySelector('#upAlbum').addEventListener('click',()=>UI.modal({
        title:'Upload Album',
        body:`<div class="field"><label>Album name</label><input type="text" data-f="name" placeholder="e.g. Heritage Day 2026"></div>
          <div class="form-row">
            <div class="field"><label>Campus</label><select data-f="branch"><option>All campuses</option>${DB.liveBranches().map(b=>`<option>${UI.esc(b.name)}</option>`).join('')}</select></div>
            <div class="field"><label>Category</label><select data-f="category"><option>Classroom</option><option>Events</option><option>Sports</option></select></div>
          </div>
          <div class="field"><label>Album photos</label><label class="file-picker">${MCIcon('upload')}<strong>Choose multiple gallery photos</strong><span data-file-name>PNG, JPG or WebP, up to 8 MB each</span><input type="file" data-f="image" multiple accept="image/png,image/jpeg,image/webp"></label></div>
          <p class="small muted">Photos go to the campus principal for approval before parents see them.</p>`,
        foot:`<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" data-s>${MCIcon('upload')} Upload</button>`,
        mount(r,close){
          r.querySelector('[data-x]').addEventListener('click',close);
          const imageInput=r.querySelector('[data-f="image"]');
          imageInput.addEventListener('change',()=>{const count=imageInput.files.length;r.querySelector('[data-file-name]').textContent=count?`${count} ${count===1?'photo':'photos'} selected`:'PNG, JPG or WebP, up to 8 MB each';});
          r.querySelector('[data-s]').addEventListener('click',async()=>{
            const v=UI.formVals(r);
            const files=Array.from(imageInput.files||[]);
            if(!v.name||!files.length){UI.toast('Album name and at least one photo are required','alert');return;}
            if(files.some(file=>file.size>8*1024*1024)){UI.toast('Each gallery photo must be smaller than 8 MB','alert');return;}
            const hues=[['#F97316','#FDBA74'],['#16A34A','#86EFAC'],['#7C3AED','#C4B5FD'],['#2563EB','#93C5FD'],['#0D9488','#5EEAD4'],['#DB2777','#F9A8D4']];
            const h=hues[v.name.length%hues.length];
            try{
              const uploaded=[];
              for(const file of files){
                const response=await MobsieApi.mutate('/api/uploads',{method:'POST',body:JSON.stringify({fileData:await fileToDataUrl(file),originalName:file.name,purpose:'gallery'})});
                uploaded.push({url:response.data.url,publicId:response.data.publicId});
              }
              DB.albums.unshift({name:v.name,school:DB.SCHOOL_NAME,branch:v.branch,category:v.category,count:uploaded.length,images:uploaded,
                date:new Date().toLocaleDateString('en-ZA'),hue1:h[0],hue2:h[1],
                imageUrl:uploaded[0].url,publicId:uploaded[0].publicId});
              DB.log('Uploaded album',v.name+' — '+v.branch,'ok');
              DB.save();
              close();UI.toast(`${uploaded.length} ${uploaded.length===1?'photo':'photos'} saved in the album`);App.refresh();
            }catch(error){UI.toast(error.message,'alert');}
          });
        }
      }));
    }
  };

  Pages.media={
    render(){
      const mediaByType=type=>DB.mediaFiles.filter(file=>file.type===type).length;
      const ICONS={Video:'video',Image:'gallery',Audio:'mic',Document:'file'};
      const TINTS={Video:'t-purple',Image:'t-orange',Audio:'t-teal',Document:'t-blue'};
      const tbl=UI.table({
        pageSize:8, rows:DB.mediaFiles,
        columns:[
          {key:'name',label:'File',render:r=>`<div class="person-cell"><span class="f-ic ${TINTS[r.type]}" style="width:36px;height:36px;border-radius:10px;display:grid;place-items:center">${MCIcon(ICONS[r.type])}</span><div class="pc-txt"><div class="cell-main">${esc(r.name)}</div><div class="cell-sub">${r.type} · ${r.size}</div></div></div>`},
          {key:'school',label:'School'},
          {key:'by',label:'Uploaded by',render:r=>UI.personCell(r.by)},
          {key:'date',label:'Date'},
          {label:'',sortable:false,render:r=>`<span style="display:inline-flex;gap:4px"><button class="icon-btn" data-fdl="${esc(r.name)}">${MCIcon('download')}</button><button class="icon-btn" data-fcopy="${esc(r.name)}">${MCIcon('copy')}</button><button class="icon-btn" data-fdel="${esc(r.name)}">${MCIcon('trash')}</button></span>`},
        ],
      });
      return `
        ${UI.pageHead('Media Library','Every file behind your school — branded assets, videos, documents.',
          `<button class="btn btn-primary" id="upFiles">${MCIcon('upload')} Upload Files</button>`)}
        <div class="grid cards-4" style="margin-bottom:20px">
          ${UI.statCard({icon:'database',tint:'t-purple',label:'Stored Files',value:F(DB.mediaFiles.length),deltaHtml:`<span class="delta flat">live records</span>`})}
          ${UI.statCard({icon:'media',tint:'t-orange',label:'Images',value:F(mediaByType('Image')),deltaHtml:`<span class="delta flat">uploaded files</span>`})}
          ${UI.statCard({icon:'video',tint:'t-blue',label:'Videos',value:F(mediaByType('Video')),deltaHtml:`<span class="delta flat">uploaded files</span>`})}
          ${UI.statCard({icon:'file',tint:'t-teal',label:'Documents',value:F(mediaByType('Document')),deltaHtml:`<span class="delta flat">uploaded files</span>`})}
        </div>
        <div class="card"><div class="card-head"><div><h3>Recent uploads</h3></div><span class="spacer"></span>
          <div class="toolbar" style="margin:0"><div class="input-wrap" style="min-width:220px">${MCIcon('search')}<input id="mQ" placeholder="Search files…"></div></div></div>
          <div class="card-body" style="padding:0;padding-top:8px">${tbl}</div></div>`;
    },
    mount(root){
      const tid=UI.lastTableId();
      root.querySelector('#mQ').addEventListener('input',e=>UI.tableFilter(tid,e.target.value));
      root.addEventListener('click',e=>{
        const del=e.target.closest('[data-fdel]');
        if(del){
          const i=DB.mediaFiles.findIndex(f=>f.name===del.dataset.fdel);
          if(i>=0){const f=DB.mediaFiles.splice(i,1)[0];DB.log('Deleted file',f.name,'warn');
            UI.toast('Deleted '+f.name);App.refresh();}
          return;
        }
        if(e.target.closest('[data-fcopy]')){UI.toast('Share link copied to clipboard');return;}
        if(e.target.closest('[data-fdl]')){
          const name=e.target.closest('[data-fdl]').dataset.fdl;
          const file=DB.mediaFiles.find(item=>item.name===name);
          UI.downloadCSV(name.replace(/[^\w]+/g,'-').toLowerCase()+'-metadata.csv',
            ['Name','Type','Size','Campus','Uploaded by','Date'],
            [[file?.name,file?.type,file?.size,file?.school,file?.by,file?.date]]);
          UI.toast('File metadata downloaded');
        }
      });
      root.querySelector('#upFiles').addEventListener('click',()=>UI.modal({
        title:'Upload Files',
        body:`<div class="field"><label>File name</label><input type="text" data-f="name" placeholder="e.g. winter-concert-poster.png"></div>
          <div class="form-row">
            <div class="field"><label>Type</label><select data-f="type"><option>Image</option><option>Video</option><option>Document</option><option>Audio</option></select></div>
            <div class="field"><label>Campus</label><select data-f="school"><option>Head Office</option>${DB.liveBranches().map(b=>`<option>${esc(b.name)}</option>`).join('')}</select></div>
          </div>`,
        foot:`<button class="btn btn-ghost" data-x>Cancel</button><button class="btn btn-primary" data-s>${MCIcon('upload')} Upload</button>`,
        mount(r,close){
          r.querySelector('[data-x]').addEventListener('click',close);
          r.querySelector('[data-s]').addEventListener('click',()=>{
            const v=UI.formVals(r);
            if(!v.name){UI.toast('Name the file first','alert');return;}
            DB.mediaFiles.unshift({name:v.name,type:v.type,size:DB.ri(1,48)/10+' MB',school:v.school,
              by:'Thandi Admin',date:'May 18, 2026'});
            DB.log('Uploaded file',v.name,'ok');
            close();UI.toast(v.name+' uploaded');App.refresh();
          });
        }
      }));
    }
  };
})();
