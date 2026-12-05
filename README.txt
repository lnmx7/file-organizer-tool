Lnmx File Organizer / منظّم الملفات
=====================================
Needs Node.js 14+ (https://nodejs.org). No packages to install — no "npm install" needed.
يحتاج Node.js 14 أو أحدث. ما يحتاج تثبيت أي حزم.

Run / التشغيل
  Windows : double-click start.bat   (or: node index.js)
  Mac/Linux: ./start.sh              (or: node index.js)

Quick mode / وضع سريع
  node index.js "C:\Users\me\Downloads"            organize by type (asks first)
  node index.js "<folder>" --date                      by date (year-month)
  node index.js "<folder>" --both                      by type then date
  node index.js "<folder>" --dups                      move duplicate files to _Duplicates
  node index.js "<folder>" --dry                       preview only, changes nothing
  node index.js "<folder>" --yes                       do not ask for confirmation
  node index.js --undo                                 undo the last operation
  Windows: you can also drag a folder onto start.bat.

Safe by design / آمن
  - Nothing is deleted: files are only moved. / ما ينحذف شي، الملفات تنتقل فقط.
  - Every operation is logged in history.json so you can undo it. / كل عملية تتسجل للتراجع.
  - Drive roots, your home folder and system folders are refused. / جذر القرص ومجلدات النظام ممنوعة.
  - Half-downloaded files (.crdownload, .part, .tmp) are skipped. / ملفات التحميل الناقصة تتجاهل.
  - Only the top level of the folder is organized (sub-folders stay as they are). / المجلدات الفرعية ما تتغير.
