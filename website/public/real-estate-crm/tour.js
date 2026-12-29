(() => {
  const tour = document.querySelector('.crm-page .tour');
  if (!tour) return;
  const strip = tour.querySelector('.tabs');
  const tabs = [...strip.querySelectorAll('button')];
  const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
  const dialog = tour.querySelector('dialog');
  const zoom = dialog.querySelector('.zoom-area');
  const title = dialog.querySelector('strong');
  const close = dialog.querySelector('.close');
  let index = 0;

  function select(next, focus = false) {
    index = next;
    tabs.forEach((tab, i) => {
      const selected = i === next;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panels[i].hidden = !selected;
    });
    if (focus) tabs[next].focus({preventScroll:true});
  }
  function expand() {
    const image = panels[index].querySelector('img').cloneNode();
    image.removeAttribute('srcset');
    image.removeAttribute('sizes');
    image.loading = 'eager';
    title.textContent = tabs[index].textContent.trim() + ' · Sample data';
    zoom.replaceChildren(image);
    dialog.showModal();
    zoom.scrollTo(0,0);
  }

  strip.setAttribute('role','tablist');
  tabs.forEach((tab,i)=>{
    tab.setAttribute('role','tab');
    const panel = panels[i];
    panel.setAttribute('role','tabpanel');
    panel.setAttribute('aria-labelledby',tab.id);
    tab.addEventListener('click',()=>select(i));
    tab.addEventListener('keydown',event=>{
      const keys = {ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1};
      if (!Object.hasOwn(keys,event.key)) return;
      event.preventDefault();
      select(keys[event.key],true);
    });
    const button = panel.querySelector('.expand');
    button.hidden = false;
    button.addEventListener('click',expand);
    panel.querySelector('img').addEventListener('click',()=>{button.focus({preventScroll:true});expand();});
  });
  select(0);
  strip.hidden = false;
  document.querySelectorAll('[data-preview]').forEach(link=>{
    link.addEventListener('click',()=>select(tabs.findIndex(tab=>tab.id==='tab-'+link.dataset.preview),true));
  });
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',event=>{if (event.target===dialog) dialog.close();});
  dialog.addEventListener('close',()=>zoom.replaceChildren());
  dialog.addEventListener('keydown',event=>{if (event.key==='Escape') event.stopPropagation();});
})();
