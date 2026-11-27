function toggleTheme(){document.body.classList.toggle('light-mode');const btn=document.querySelector('.theme-toggle');if(btn)btn.textContent=document.body.classList.contains('light-mode')?'☀':'☾';localStorage.setItem('shopnoz-theme',document.body.classList.contains('light-mode')?'light':'dark')}
window.addEventListener('load',()=>{if(localStorage.getItem('shopnoz-theme')==='light'){document.body.classList.add('light-mode');const btn=document.querySelector('.theme-toggle');if(btn)btn.textContent='☀'}})
function openImageSearch(){document.getElementById('imageSearchModal').classList.add('active')}
function closeImageSearch(){document.getElementById('imageSearchModal').classList.remove('active')}
function previewDressImage(e){const file=e.target.files&&e.target.files[0];const preview=document.getElementById('imagePreview');if(!file||!preview)return;preview.src=URL.createObjectURL(file);preview.style.display='block'}
function demoImageSearch(){const preview=document.getElementById('imagePreview');if(!preview||!preview.src){alert('Please upload a dress image first.');return}alert('Demo image search ready. Connect the Backend/AI to show similar products.')}
