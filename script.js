document.addEventListener('DOMContentLoaded', function() {
    // 浏览器检测：仅允许 Edge
    const isEdge = /Edg\//.test(navigator.userAgent);
    if (!isEdge) {
        document.body.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:center;height:100vh;
                        background:#f8f9fa;font-family:'Microsoft YaHei',sans-serif;text-align:center;padding:40px;">
                <div>
                    <div style="font-size:64px;margin-bottom:20px;">🚫</div>
                    <h1 style="color:#2c3e50;margin-bottom:16px;">请使用 Edge 浏览器</h1>
                    <p style="color:#666;font-size:1.1rem;margin-bottom:24px;">
                        本工具依赖 Microsoft Edge 浏览器的语音引擎，<br>其他浏览器无法正常使用。
                    </p>
                    <a href="https://www.microsoft.com/edge"
                       style="display:inline-block;padding:12px 32px;background:#1976d2;color:#fff;
                              border-radius:8px;text-decoration:none;font-size:1rem;">
                        下载 Edge 浏览器
                    </a>
                </div>
            </div>`;
        return;
    }

    // 获取DOM元素
    const textEditor = document.getElementById('textEditor');
    const zhVoiceSelect = document.getElementById('zhVoiceSelect');
    const enVoiceSelect = document.getElementById('enVoiceSelect');
    const zhGender = document.getElementById('zhGender');
    const enGender = document.getElementById('enGender');
    const enAccent = document.getElementById('enAccent');
    const speedRange = document.getElementById('speedRange');
    const speedValue = document.getElementById('speedValue');
    const applySettingsBtn = document.getElementById('applySettingsBtn');
    const playBtn = document.getElementById('playBtn');
    const stopBtn = document.getElementById('stopBtn');
    const clearBtn = document.getElementById('clearBtn');
    const addPauseBtn = document.getElementById('addPauseBtn');
    const addDingBtn = document.getElementById('addDingBtn');
    const setRepeatBtn = document.getElementById('setRepeatBtn');
    const exportMp3Btn = document.getElementById('exportMp3Btn');
    const repeatInput = document.getElementById('repeatInput');
    const pauseInput = document.getElementById('pauseInput');
    
    // 语音合成器
    const synth = window.speechSynthesis;
    let voices = [];
    let currentUtterance = null;
    let isPlaying = false;
    
    // 添加强制停止标志
    let forceStop = false;
    
    // 初始化全局计时器数组
    window.audioTimeouts = [];
    
    // 存储文本片段的设置
    const textSettings = new Map();

    // 当前正在编辑的停顿标记
    let activePauseMark = null;
    
    // 清除所有音频相关的资源
    function clearAllAudioResources() {
        // 设置强制停止标志
        forceStop = true;
        
        // 取消所有语音合成
        if (synth) {
            try {
                synth.cancel();
                // 某些浏览器可能需要连续多次调用cancel来确保停止
                setTimeout(() => {
                    synth.cancel();
                }, 50);
            } catch (err) {
                console.error('取消语音合成时出错:', err);
            }
        }
        
        // 清除所有定时器
        if (window.audioTimeouts && window.audioTimeouts.length > 0) {
            console.log(`清除${window.audioTimeouts.length}个待执行的定时器`);
            window.audioTimeouts.forEach(timeoutId => {
                clearTimeout(timeoutId);
            });
            window.audioTimeouts = [];
        }
        
        // 移除所有活动停顿状态
        document.querySelectorAll('.pause-mark.active').forEach(el => {
            el.classList.remove('active');
        });
        
        // 清除所有停顿指示器
        document.querySelectorAll('.pause-indicator').forEach(el => {
            if (document.body.contains(el)) {
                document.body.removeChild(el);
            }
        });
        
        currentUtterance = null;
        isPlaying = false;
        
        // 延迟后重置强制停止标志
        setTimeout(() => {
            forceStop = false;
        }, 150);
        
        console.log('已停止所有音频播放');
    }
    
    // 页面卸载时清除所有资源
    window.addEventListener('beforeunload', clearAllAudioResources);

    // 语言切换标签
    const langTabs = document.querySelectorAll('.lang-tab');
    const voicePanels = document.querySelectorAll('.vc-panel');
    langTabs.forEach(tab => {
        tab.addEventListener('click', function() {
            langTabs.forEach(t => t.classList.remove('active'));
            voicePanels.forEach(p => p.classList.remove('active'));
            this.classList.add('active');
            const lang = this.getAttribute('data-lang');
            document.getElementById(`${lang}VoicePanel`).classList.add('active');
        });
    });
    
    // 精选高质量语音排名（数字越小排名越高）
    const VOICE_PRIORITY = {
        // 中文女声
        'xiaoxiao': 1, 'xiaoyi': 2, 'xiaorui': 3, 'xiaomo': 4, 'xiaoyu': 5,
        // 中文男声
        'yunxi': 1, 'yunjian': 2, 'xiaofeng': 3, 'yunyang': 4,
        // 英文女声
        'jenny': 1, 'ava': 2, 'sonia': 3, 'aria': 4,
        // 英文男声
        'guy': 1, 'brian': 2, 'ryan': 3, 'andrew': 4,
    };

    // 浏览器语音名 -> edge-tts 语音名 映射
    const BROWSER_TO_EDGE_VOICE = {
        'xiaoxiao': 'zh-CN-XiaoxiaoNeural', 'xiaoyi': 'zh-CN-XiaoyiNeural',
        'xiaorui': 'zh-CN-XiaoruiNeural', 'xiaomo': 'zh-CN-XiaomoNeural',
        'yunxi': 'zh-CN-YunxiNeural', 'yunjian': 'zh-CN-YunjianNeural',
        'xiaofeng': 'zh-CN-XiaofengNeural', 'xiaoyu': 'zh-CN-XiaoyuNeural',
        'yunyang': 'zh-CN-YunyangNeural',
        'jenny': 'en-US-JennyNeural', 'ava': 'en-US-AvaNeural',
        'sonia': 'en-GB-SoniaNeural', 'aria': 'en-US-AriaNeural',
        'guy': 'en-US-GuyNeural', 'brian': 'en-US-BrianNeural',
        'ryan': 'en-GB-RyanNeural', 'andrew': 'en-US-AndrewNeural',
    };

    // 从浏览器语音名查找对应的 edge-tts 语音名
    function findEdgeVoiceName(browserVoiceName) {
        const lower = browserVoiceName.toLowerCase();
        for (const [key, edgeName] of Object.entries(BROWSER_TO_EDGE_VOICE)) {
            if (lower.includes(key)) return edgeName;
        }
        return null;
    }

    // 自定义语音排序函数
    function sortVoices(a, b) {
        const aName = a.option.textContent.toLowerCase();
        const bName = b.option.textContent.toLowerCase();

        let aPriority = Infinity, bPriority = Infinity;
        for (const [key, rank] of Object.entries(VOICE_PRIORITY)) {
            if (aName.includes(key)) aPriority = Math.min(aPriority, rank);
            if (bName.includes(key)) bPriority = Math.min(bPriority, rank);
        }

        const aIsMs = aName.includes('microsoft') || aName.includes('online');
        const bIsMs = bName.includes('microsoft') || bName.includes('online');
        if (!aIsMs && aPriority === Infinity) aPriority = 100;
        if (!bIsMs && bPriority === Infinity) bPriority = 100;

        if (aPriority !== bPriority) return aPriority - bPriority;

        const aLang = a.option.getAttribute('data-lang').toLowerCase();
        const bLang = b.option.getAttribute('data-lang').toLowerCase();
        const aIsStd = aLang.includes('zh-cn') || aLang.includes('en-us') || aLang.includes('en-gb');
        const bIsStd = bLang.includes('zh-cn') || bLang.includes('en-us') || bLang.includes('en-gb');
        if (aIsStd !== bIsStd) return aIsStd ? -1 : 1;

        return 0;
    }
    
    // 加载可用的语音并按语言和性别分类
    function loadVoices() {
        voices = synth.getVoices();
        
        // 清空下拉菜单
        zhVoiceSelect.innerHTML = '';
        enVoiceSelect.innerHTML = '';
        
        // 按语言和性别分类语音
        const zhVoices = {
            male: [],
            female: []
        };
        
        const enVoices = {
            male: [],
            female: []
        };
        
        // 使用更精确的正则表达式判断中文和英文，以及性别
        const zhRegex = /zh|chinese|cmn/i;
        const enRegex = /en|english/i;
        const usEnRegex = /en-us/i;
        
        // 检测是否为Edge浏览器（通常Edge浏览器的语音带有Online）
        const isEdgeBrowser = /Edg/.test(navigator.userAgent) || voices.some(v => v.name.includes('Online'));
        console.log(`检测到${isEdgeBrowser ? 'Edge浏览器' : '非Edge浏览器'}, 共有语音${voices.length}个`);
        
        // 扩展性别检测关键词
        const maleRegex = /male|man|guy|boy|david|eric|mike|thomas|william|richard|robert|john|james|michael|george|andrew|brian|christopher|ryan/i;
        const femaleRegex = /female|woman|girl|lady|mary|jennifer|linda|susan|karen|nancy|lisa|betty|sandra|jenny|aria|zira|catherine|elizabeth|emma|ava|michelle|sonia/i;
        
        // 添加中文和英文男/女声名称检测
        const chineseMaleNames = /yunxi|yunjian|xiaofeng|bowen|yunyang|yunhao|yunze/i;
        const chineseFemaleNames = /xiaoxiao|xiaorui|xiaomei|xiaomo|xiaoqiu|xiaoyi|xiaoyu|huihui|yaoyao|kangkang/i;
        
        // 特定产品的语音性别对应
        const knownVoiceGenders = {
            // Microsoft英文语音 - Edge浏览器中的Online语音
            'microsoft ava online': 'female',
            'microsoft andrew online': 'male',
            'microsoft emma online': 'female',
            'microsoft brian online': 'male',
            'microsoft aria online': 'female',
            'microsoft sonia online': 'female',
            'microsoft ryan online': 'male',
            'microsoft andrewmultilingual online': 'male',
            'microsoft avamultilingual online': 'female',
            'microsoft brianmultilingual online': 'male',
            'microsoft christopher online': 'male',
            'microsoft emmamultilingual online': 'female',
            'microsoft eric online': 'male',
            'microsoft guy online': 'male',
            'microsoft michelle online': 'female',
            
            // Microsoft中文语音
            'microsoft kangkang': 'female',
            'microsoft xiaoyi online': 'female',
            'microsoft xiaoxiao online': 'female',
            'microsoft xiaorui online': 'female',
            'microsoft xiaomo online': 'female',
            'microsoft xiaoyu online': 'female',
            'microsoft yunxi online': 'male',
            'microsoft yunjian online': 'male',
            'microsoft xiaofeng online': 'male',
            'microsoft yunyang online': 'male',
            
            // Microsoft英文语音 - 标准版
            'microsoft david': 'male',
            'microsoft mark': 'male',
            'microsoft james': 'male',
            'microsoft zira': 'female',
            'microsoft catherine': 'female',
            'microsoft aria': 'female',
            
            // Google英文语音
            'google us english': 'male',
            'google uk english male': 'male',
            'google uk english female': 'female',
            
            // 其他常见语音
            'alex': 'male',
            'fred': 'male', 
            'samantha': 'female',
            'victoria': 'female',
            'tessa': 'female',
            'karen': 'female',
            'daniel': 'male',
            'moira': 'female',
            'rishi': 'male',
            'salli': 'female'
        };
        
        console.log(`发现${voices.length}个语音引擎`);
        
        voices.forEach((voice, i) => {
            // 创建选项
            const option = document.createElement('option');
            option.textContent = `${voice.name} (${voice.lang})`;
            option.setAttribute('data-lang', voice.lang);
            option.setAttribute('data-name', voice.name);
            option.value = i;
            
            // 判断语言
            const isZh = zhRegex.test(voice.lang) || zhRegex.test(voice.name);
            const isEn = enRegex.test(voice.lang) || enRegex.test(voice.name);
            const isUsEn = usEnRegex.test(voice.lang);
            
            // 只处理中文和英文语音，跳过其他语音
            if (!isZh && !isEn) {
                return; // 跳过非中文和英文语音
            }
            
            // 判断性别 (通过多种方式综合判断)
            const voiceName = voice.name.toLowerCase();
            
            // 1. 检查已知语音名称的性别 - 完全匹配优先
            let gender = 'unknown';
            
            // 特别处理Edge浏览器中的Online语音
            if (isEdgeBrowser && voiceName.includes('microsoft') && voiceName.includes('online')) {
                // 记录Edge浏览器的语音，帮助调试
                console.log(`Edge浏览器语音: ${voice.name}`);
                
                // 使用更精确的匹配方式
                for (const [name, knownGender] of Object.entries(knownVoiceGenders)) {
                    if (voiceName.includes(name)) {
                        gender = knownGender;
                        console.log(`已识别Edge语音 ${voice.name} 的性别为: ${gender}`);
                        break;
                    }
                }
            } else {
                // 非Edge浏览器语音的常规匹配
                for (const [name, knownGender] of Object.entries(knownVoiceGenders)) {
                    if (voiceName.includes(name)) {
                        gender = knownGender;
                        break;
                    }
                }
            }
            
            // 2. 如果没有匹配已知名称，使用关键词检测
            if (gender === 'unknown') {
                const isMale = maleRegex.test(voiceName) || chineseMaleNames.test(voiceName);
                const isFemale = femaleRegex.test(voiceName) || chineseFemaleNames.test(voiceName);
                
                if (isMale) gender = 'male';
                if (isFemale) gender = 'female';
            }
            
            // 记录检测到的性别信息（调试用）
            console.log(`语音: ${voice.name}, 语言: ${voice.lang}, 检测到的性别: ${gender}`);
            
            // 存储属性到选项
            option.setAttribute('data-gender', gender);
            
            // 分类到相应语言和性别
            if (isZh) {
                const clone = option.cloneNode(true);
                if (gender === 'male') {
                    zhVoices.male.push({index: i, option: clone});
                } else if (gender === 'female') {
                    zhVoices.female.push({index: i, option: clone});
                } else {
                    // 无法确定性别的放到两个分类中
                    zhVoices.male.push({index: i, option: clone.cloneNode(true)});
                    zhVoices.female.push({index: i, option: clone});
                }
            }
            
            if (isEn) {
                // 根据口音设置筛选英文语音
                const selectedAccent = enAccent.value;
                const isUsVoice = voice.lang.toLowerCase().includes('en-us');
                const isGbVoice = voice.lang.toLowerCase().includes('en-gb');

                // 美音模式只保留 en-us；英音模式只保留 en-gb
                const accentMatch = (selectedAccent === 'us' && isUsVoice) ||
                                    (selectedAccent === 'gb' && isGbVoice);

                if (accentMatch) {
                    const clone = option.cloneNode(true);
                    if (gender === 'male') {
                        enVoices.male.push({index: i, option: clone});
                    } else if (gender === 'female') {
                        enVoices.female.push({index: i, option: clone});
                    } else {
                        enVoices.male.push({index: i, option: clone.cloneNode(true)});
                        enVoices.female.push({index: i, option: clone});
                    }
                }
            }
        });
        
        // 对语音列表进行排序，将最标准的美音置顶
        zhVoices.male.sort(sortVoices);
        zhVoices.female.sort(sortVoices);
        enVoices.male.sort(sortVoices);
        enVoices.female.sort(sortVoices);

        // 每类只保留效果最好的4个
        zhVoices.male = zhVoices.male.slice(0, 4);
        zhVoices.female = zhVoices.female.slice(0, 4);
        enVoices.male = enVoices.male.slice(0, 4);
        enVoices.female = enVoices.female.slice(0, 4);
        
        // 更新语音选择器
        updateVoiceSelectors(zhVoices, zhGender.value, zhVoiceSelect);
        updateVoiceSelectors(enVoices, enGender.value, enVoiceSelect);
        
        console.log(`语音加载完成：中文男声${zhVoices.male.length}个，中文女声${zhVoices.female.length}个，英文男声${enVoices.male.length}个，英文女声${enVoices.female.length}个`);
        
        // 更新当前选择的语音信息
        updateSelectedVoiceInfo('zh');
        updateSelectedVoiceInfo('en');
    }
    
    // 根据性别过滤更新语音选择器
    function updateVoiceSelectors(voicesByGender, selectedGender, voiceSelect) {
        // 清空选择器
        voiceSelect.innerHTML = '';
        
        // 添加选项
        if (selectedGender === 'all') {
            // 男声
            if (voicesByGender.male.length > 0) {
                const maleGroup = document.createElement('optgroup');
                maleGroup.label = '男声';
                voicesByGender.male.forEach(voice => {
                    maleGroup.appendChild(voice.option);
                });
                voiceSelect.appendChild(maleGroup);
            }
            
            // 女声
            if (voicesByGender.female.length > 0) {
                const femaleGroup = document.createElement('optgroup');
                femaleGroup.label = '女声';
                voicesByGender.female.forEach(voice => {
                    femaleGroup.appendChild(voice.option);
                });
                voiceSelect.appendChild(femaleGroup);
            }
        } else if (selectedGender === 'male') {
            // 只添加男声
            voicesByGender.male.forEach(voice => {
                voiceSelect.appendChild(voice.option);
            });
        } else if (selectedGender === 'female') {
            // 只添加女声
            voicesByGender.female.forEach(voice => {
                voiceSelect.appendChild(voice.option);
            });
        }
        
        // 如果有选项，选择第一个
        if (voiceSelect.options.length > 0) {
            voiceSelect.selectedIndex = 0;
            console.log(`根据性别'${selectedGender}'筛选后，剩余${voiceSelect.options.length}个语音选项`);
        } else {
            console.warn(`警告：根据性别'${selectedGender}'筛选后，没有找到匹配的语音选项`);
        }
    }
    
    // 更新语音选择器的事件监听
    zhVoiceSelect.addEventListener('change', function() {
        updateSelectedVoiceInfo('zh');
    });

    enVoiceSelect.addEventListener('change', function() {
        updateSelectedVoiceInfo('en');
    });

    // 性别选择变化时更新语音列表
    zhGender.addEventListener('change', function() {
        console.log(`中文性别设置改变为: ${this.value}`);
        loadVoices();
        setTimeout(() => updateSelectedVoiceInfo('zh'), 100); // 稍微延迟确保列表已更新
    });

    enGender.addEventListener('change', function() {
        console.log(`英文性别设置改变为: ${this.value}`);
        loadVoices();
        setTimeout(() => updateSelectedVoiceInfo('en'), 100);
    });

    enAccent.addEventListener('change', function() {
        console.log(`英文口音设置改变为: ${this.value}`);
        loadVoices();
        setTimeout(() => updateSelectedVoiceInfo('en'), 100);
    });

    // 显示选择的语音信息
    function updateSelectedVoiceInfo(lang) {
        if (lang === 'zh' && zhVoiceSelect.selectedIndex >= 0) {
            const selectedVoice = voices[zhVoiceSelect.value];
            const gender = getVoiceGender(selectedVoice);
            console.log(`当前选择的中文语音: ${selectedVoice.name}, 性别: ${gender}, 索引: ${zhVoiceSelect.value}`);
        } else if (lang === 'en' && enVoiceSelect.selectedIndex >= 0) {
            const selectedVoice = voices[enVoiceSelect.value];
            const gender = getVoiceGender(selectedVoice);
            console.log(`当前选择的英文语音: ${selectedVoice.name}, 性别: ${gender}, 索引: ${enVoiceSelect.value}`);
        }
    }
    
    // 确保获取语音列表
    if (synth.onvoiceschanged !== undefined) {
        synth.onvoiceschanged = loadVoices;
    }
    
    // 如果浏览器立即加载了语音，直接调用loadVoices
    if (voices.length > 0) {
        loadVoices();
    } else {
        // 尝试延迟加载语音
        setTimeout(loadVoices, 1000);
    }
    
    // 更新速度显示值
    speedRange.addEventListener('input', function() {
        speedValue.textContent = `${this.value}x`;
    });
    
    // 生成唯一ID
    function generateId() {
        return Math.random().toString(36).substring(2, 15) + 
               Math.random().toString(36).substring(2, 15);
    }
    
    // 检测文本语言
    function detectLanguage(text) {
        // 自动检测
        const zhChars = text.match(/[\u4e00-\u9fa5]/g);
        const enChars = text.match(/[a-zA-Z]/g);
        
        const zhCount = zhChars ? zhChars.length : 0;
        const enCount = enChars ? enChars.length : 0;
        
        // 根据字符数量比例判断语言
        if (zhCount > enCount) {
            return 'zh';
        } else {
            return 'en';
        }
    }
    
    // 应用设置到选中文本
    applySettingsBtn.addEventListener('click', function() {
        const selection = window.getSelection();
        
        if (selection.rangeCount === 0 || selection.toString().trim() === '') {
            alert('请先选择文本再应用设置');
            return;
        }
        
        const range = selection.getRangeAt(0);
        const selectedText = selection.toString();
        
        // 检查选区是否已经在text-with-settings元素内部
        let existingSpan = null;
        let closestSettingsParent = range.commonAncestorContainer;
        
        // 如果选择的是文本节点，则查找父元素
        if (closestSettingsParent.nodeType === Node.TEXT_NODE) {
            closestSettingsParent = closestSettingsParent.parentElement;
        }
        
        // 检查是否在已有设置元素内或者是已有设置元素
        while (closestSettingsParent && closestSettingsParent !== textEditor) {
            if (closestSettingsParent.classList && closestSettingsParent.classList.contains('text-with-settings')) {
                existingSpan = closestSettingsParent;
                break;
            }
            closestSettingsParent = closestSettingsParent.parentElement;
        }
        
        // 使用当前激活的语言标签决定语言（尊重用户选择，而非自动检测）
        const activeTabLang = document.querySelector('.lang-tab.active').getAttribute('data-lang');
        const detectedLang = activeTabLang;
        // 英文时根据口音设置调整语言代码
        const effectiveLang = detectedLang === 'en' && enAccent.value === 'gb' ? 'en-gb' : detectedLang;

        // 获取对应语言的语音选择和性别
        let voiceIndex;
        let gender;
        if (detectedLang === 'zh') {
            voiceIndex = zhVoiceSelect.value;
            gender = zhGender.value;
        } else {
            voiceIndex = enVoiceSelect.value;
            gender = enGender.value;
        }
        
        // 获取选定的voice对象
        const selectedVoice = voices[voiceIndex];
        
        if (existingSpan) {
            // 如果已经存在设置，则更新现有设置
            const textId = existingSpan.getAttribute('data-id');

            if (gender === 'male') {
                existingSpan.className = `text-with-settings text-${detectedLang} text-male`;
            } else if (gender === 'female') {
                existingSpan.className = `text-with-settings text-${detectedLang} text-female`;
            } else {
                existingSpan.className = `text-with-settings text-${detectedLang}`;
            }

            existingSpan.setAttribute('data-lang', effectiveLang);
            existingSpan.setAttribute('data-gender', gender);

            const repeatValue = existingSpan.hasAttribute('data-repeat') ?
                parseInt(existingSpan.getAttribute('data-repeat')) : 1;

            textSettings.set(textId, {
                voice: selectedVoice,
                text: selectedText,
                rate: parseFloat(speedRange.value),
                pause: 0,
                repeat: repeatValue,
                lang: effectiveLang,
                gender: gender
            });
        } else {
            // 如果不存在设置，则创建新的设置元素
            // 创建包含选中文本的span元素
            const span = document.createElement('span');
            
            // 根据性别设置类名
            if (gender === 'male') {
                span.className = `text-with-settings text-${detectedLang} text-male`;
            } else if (gender === 'female') {
                span.className = `text-with-settings text-${detectedLang} text-female`;
            } else {
                span.className = `text-with-settings text-${detectedLang}`;
            }
            
            span.textContent = selectedText;
            
            // 为这段文本生成唯一ID
            const textId = generateId();
            span.setAttribute('data-id', textId);
            span.setAttribute('data-lang', effectiveLang);
            span.setAttribute('data-gender', gender);

            // 设置默认朗读次数为1，不显示次数标记
            const defaultRepeat = 1;

            // 存储这段文本的设置信息
            textSettings.set(textId, {
                voice: selectedVoice,
                text: selectedText,
                rate: parseFloat(speedRange.value),
                pause: 0, // 默认不添加停顿
                repeat: defaultRepeat,
                lang: effectiveLang,
                gender: gender // 添加性别信息
            });
            
            // 替换选中的文本为带设置的span
            range.deleteContents();
            range.insertNode(span);
            
            console.log(`已应用${detectedLang === 'zh' ? '中文' : '英文'}${gender === 'male' ? '男声' : gender === 'female' ? '女声' : '自动'}设置`);
        }
        
        // 清除选择
        selection.removeAllRanges();
    });
    
    // 清除正在编辑的停顿标记高亮
    function clearActivePauseMark() {
        if (activePauseMark) {
            activePauseMark.classList.remove('editing');
            activePauseMark = null;
        }
    }

    // 编辑器点击时清除停顿标记高亮
    textEditor.addEventListener('mousedown', function(e) {
        if (!e.target.closest('.pause-mark')) {
            clearActivePauseMark();
        }
    });

    // 停顿输入框实时更新正在编辑的停顿标记
    pauseInput.addEventListener('input', function() {
        if (activePauseMark) {
            let val = parseFloat(this.value);
            if (isNaN(val) || val < 0.5) val = 0.5;
            if (val > 10) val = 10;
            val = Math.round(val * 10) / 10;
            activePauseMark.setAttribute('data-pause', val.toString());
            activePauseMark.title = `停顿 ${val} 秒`;
        }
    });

    // 添加停顿按钮事件
    addPauseBtn.addEventListener('click', function() {
        // 如果正在编辑某个停顿标记，点击按钮确认修改并退出编辑
        if (activePauseMark) {
            let val = parseFloat(pauseInput.value);
            if (isNaN(val) || val < 0.5) val = 0.5;
            if (val > 10) val = 10;
            val = Math.round(val * 10) / 10;
            activePauseMark.setAttribute('data-pause', val.toString());
            activePauseMark.title = `停顿 ${val} 秒`;
            clearActivePauseMark();
            return;
        }

        const selection = window.getSelection();

        if (selection.rangeCount === 0) {
            alert('请先将光标放在需要添加停顿的位置');
            return;
        }

        // 从输入框读取停顿时间
        const pauseTime = parseFloat(pauseInput.value) || 3;

        const range = selection.getRangeAt(0);

        // 检查光标是否在text-with-settings内部
        let isInsideRepeatedText = false;
        let parentWithSettings = null;
        let container = range.commonAncestorContainer;

        // 如果是文本节点，获取父元素
        if (container.nodeType === Node.TEXT_NODE) {
            container = container.parentElement;
        }

        // 向上查找最近的text-with-settings祖先元素
        while (container && container !== textEditor) {
            if (container.classList && container.classList.contains('text-with-settings')) {
                isInsideRepeatedText = true;
                parentWithSettings = container;
                break;
            }
            container = container.parentElement;
        }

        console.log(`添加停顿 - 位置: ${isInsideRepeatedText ? '重复文本内部' : '普通位置'}`);

        // 创建停顿标记 - 只显示图标
        const pauseElement = document.createElement('span');
        // 为每个停顿元素添加唯一标识符
        const pauseId = 'pause-' + generateId();
        pauseElement.className = 'pause-mark pause-icon-only';
        pauseElement.setAttribute('data-pause', pauseTime.toString());
        pauseElement.setAttribute('data-pause-id', pauseId);
        pauseElement.innerHTML = `<i class="fas fa-hourglass pause-icon"></i><i class="fas fa-times delete-pause" title="删除停顿"></i>`;
        pauseElement.title = `停顿 ${pauseTime} 秒`;

        // 在光标位置插入停顿标记
        range.insertNode(pauseElement);

        // 将光标移到停顿标记后面
        range.setStartAfter(pauseElement);
        range.setEndAfter(pauseElement);
        selection.removeAllRanges();
        selection.addRange(range);

        // 如果在重复文本内部添加，添加一个提示
        if (isInsideRepeatedText) {
            const repeatTimes = parentWithSettings.getAttribute('data-repeat') || '1';
            console.log(`已在重复${repeatTimes}次的文本内部添加${pauseTime}秒停顿`);
        } else {
            console.log(`已在光标位置添加${pauseTime}秒停顿`);
        }

        // 点击停顿标记 → 激活编辑模式，将值填入输入框
        pauseElement.addEventListener('click', function(event) {
            if (event.target.classList.contains('delete-pause')) {
                return;
            }
            // 清除之前的高亮
            clearActivePauseMark();
            // 激活当前标记
            activePauseMark = this;
            this.classList.add('editing');
            // 将当前停顿时间填入输入框
            const currentPauseTime = parseFloat(this.getAttribute('data-pause') || '3');
            pauseInput.value = currentPauseTime;
            pauseInput.focus();
            pauseInput.select();
        });

        // 添加删除按钮事件监听器
        pauseElement.querySelector('.delete-pause').addEventListener('click', function(event) {
            event.stopPropagation();
            if (activePauseMark === pauseElement) {
                clearActivePauseMark();
            }
            pauseElement.parentNode.removeChild(pauseElement);
        });
    });

    // 使用 Web Audio API 播放叮咚声
    function playDingSound() {
        return new Promise(resolve => {
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            const now = ctx.currentTime;

            // 第一声 "叮" - 880Hz
            const osc1 = ctx.createOscillator();
            const gain1 = ctx.createGain();
            osc1.type = 'sine';
            osc1.frequency.value = 880;
            gain1.gain.setValueAtTime(0.5, now);
            gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
            osc1.connect(gain1);
            gain1.connect(ctx.destination);
            osc1.start(now);
            osc1.stop(now + 0.3);

            // 第二声 "咚" - 660Hz，延迟0.25秒
            const osc2 = ctx.createOscillator();
            const gain2 = ctx.createGain();
            osc2.type = 'sine';
            osc2.frequency.value = 660;
            gain2.gain.setValueAtTime(0.5, now + 0.25);
            gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.7);
            osc2.connect(gain2);
            gain2.connect(ctx.destination);
            osc2.start(now + 0.25);
            osc2.stop(now + 0.7);

            setTimeout(() => { ctx.close(); resolve(); }, 800);
        });
    }

    // 添加叮咚声按钮事件
    addDingBtn.addEventListener('click', function() {
        const selection = window.getSelection();
        if (selection.rangeCount === 0) {
            alert('请先将光标放在需要插入叮咚声的位置');
            return;
        }

        const range = selection.getRangeAt(0);
        const dingElement = document.createElement('span');
        const dingId = 'ding-' + generateId();
        dingElement.className = 'ding-mark';
        dingElement.setAttribute('data-ding-id', dingId);
        dingElement.innerHTML = '<i class="fas fa-bell"></i> 叮咚 <i class="fas fa-times delete-ding" title="删除"></i>';

        range.insertNode(dingElement);
        range.setStartAfter(dingElement);
        range.setEndAfter(dingElement);
        selection.removeAllRanges();
        selection.addRange(range);

        // 预听叮咚声
        playDingSound();

        // 删除按钮事件
        dingElement.querySelector('.delete-ding').addEventListener('click', function(event) {
            event.stopPropagation();
            dingElement.parentNode.removeChild(dingElement);
        });
    });
    
    // 播放按钮事件
    playBtn.addEventListener('click', function() {
        // 重置强制停止标志
        forceStop = false;
        
        // 显示所有已设置的文本元素及其属性
        console.log('------------ 调试信息 ------------');
        console.log('当前存储的文本设置数量:', textSettings.size);
        
        // 查找文档中所有带设置的文本元素
        const allSettingsElements = textEditor.querySelectorAll('.text-with-settings');
        console.log('文档中的text-with-settings元素数量:', allSettingsElements.length);
        
        allSettingsElements.forEach(el => {
            const textId = el.getAttribute('data-id');
            const repeat = el.getAttribute('data-repeat');
            const settings = textSettings.get(textId);
            
            console.log('元素信息:', {
                id: textId,
                'data-repeat': repeat || '(无，默认为1)',
                text: el.textContent.substring(0, 20) + (el.textContent.length > 20 ? '...' : ''),
                设置信息: settings ? `repeat=${settings.repeat || 1}, lang=${settings.lang}` : '未找到'
            });
        });
        console.log('--------------------------------');
        
        // 如果已经在播放，不做任何操作
        if (isPlaying) {
            return;
        }
        
        // 确保之前的播放任务完全停止
        synth.cancel();
        
        // 清除所有可能存在的定时器
        if (window.audioTimeouts && window.audioTimeouts.length > 0) {
            window.audioTimeouts.forEach(timeoutId => {
                clearTimeout(timeoutId);
            });
            window.audioTimeouts = [];
        }
        
        // 检查编辑器内容，如果为空则提示用户
        if (!textEditor.textContent.trim()) {
            alert('请先输入文本再播放');
            return;
        }
        
        // 创建一个临时的div来解析HTML内容
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = textEditor.innerHTML;
        
        // 将播放队列存储在数组中
        const playQueue = [];
        
        // 查找所有带设置的文本片段和停顿标记
        const textWithSettings = tempDiv.querySelectorAll('.text-with-settings');
        const pauseMarks = tempDiv.querySelectorAll('.pause-mark');
        const dingMarks = tempDiv.querySelectorAll('.ding-mark');

        if (textWithSettings.length === 0 && pauseMarks.length === 0 && dingMarks.length === 0) {
            // 如果没有设置过的文本和停顿标记，则使用默认设置播放全部内容
            const text = tempDiv.textContent;
            const detectedLang = detectLanguage(text);
            
            // 获取对应语言的性别设置
            const gender = detectedLang === 'zh' ? zhGender.value : enGender.value;
            
            // 根据检测到的语言和性别选择默认语音
            let defaultVoice;
            const voiceIndex = detectedLang === 'zh' ? zhVoiceSelect.value : enVoiceSelect.value;
            defaultVoice = voices[voiceIndex];
            
            console.log(`使用默认${detectedLang === 'zh' ? '中文' : '英文'}${gender === 'male' ? '男声' : gender === 'female' ? '女声' : '自动'}设置`);
            
            const defaultSettings = {
                voice: defaultVoice,
                rate: parseFloat(speedRange.value),
                pause: 0,
                repeat: 1, // 默认朗读一次
                lang: detectedLang,
                gender: gender // 添加性别信息到默认设置
            };
            
            for (let i = 0; i < defaultSettings.repeat; i++) {
                playQueue.push({
                    text: text,
                    settings: defaultSettings
                });
            }
        } else {
            // 解析文档，生成播放队列
            // 将所有节点转换为数组，按照文档顺序排序
            const allNodes = Array.from(tempDiv.querySelectorAll('*'));
            const sortedNodes = [];
            
            // 深度优先遍历，保持节点顺序
            function traverse(node) {
                if (node.nodeType === Node.TEXT_NODE) {
                    if (node.textContent.trim()) {
                        sortedNodes.push(node);
                    }
                } else if (node.classList && node.classList.contains('text-with-settings')) {
                    sortedNodes.push(node);
                } else if (node.classList && node.classList.contains('pause-mark')) {
                    sortedNodes.push(node);
                } else if (node.classList && node.classList.contains('ding-mark')) {
                    sortedNodes.push(node);
                } else {
                    for (const child of node.childNodes) {
                        traverse(child);
                    }
                }
            }
            
            // 从根节点开始遍历
            traverse(tempDiv);
            
            // 处理所有节点
            for (const node of sortedNodes) {
                if (node.nodeType === Node.TEXT_NODE) {
                    // 普通文本使用默认设置
                    if (node.textContent.trim()) {
                        const text = node.textContent;
                        const detectedLang = detectLanguage(text);
                        
                        // 获取对应语言的性别设置
                        const gender = detectedLang === 'zh' ? zhGender.value : enGender.value;
                        
                        // 根据检测到的语言和性别选择默认语音
                        let defaultVoice;
                        const voiceIndex = detectedLang === 'zh' ? zhVoiceSelect.value : enVoiceSelect.value;
                        defaultVoice = voices[voiceIndex];
                        
                        // 为了播放时显示性别相关样式，创建一个临时span
                        const tempSpan = document.createElement('span');
                        if (gender === 'male') {
                            tempSpan.className = `text-${detectedLang} text-male`;
                        } else if (gender === 'female') {
                            tempSpan.className = `text-${detectedLang} text-female`;
                        } else {
                            tempSpan.className = `text-${detectedLang}`;
                        }
                        tempSpan.textContent = text;
                        
                        // 替换原始文本节点
                        if (node.parentNode) {
                            node.parentNode.replaceChild(tempSpan, node);
                        }
                        
                        const defaultSettings = {
                            voice: defaultVoice,
                            rate: parseFloat(speedRange.value),
                            pause: 0,
                            repeat: 1, // 设置默认朗读次数为1
                            lang: detectedLang,
                            gender: gender
                        };
                        
                        playQueue.push({
                            text: text,
                            settings: defaultSettings
                        });
                    }
                } else if (node.classList && node.classList.contains('pause-mark')) {
                    const pauseTime = parseFloat(node.getAttribute('data-pause') || '3');
                    playQueue.push({
                        pause: pauseTime * 1000,
                        pauseElement: node,
                        pauseInfo: {
                            id: node.getAttribute('data-pause-id'),
                            time: pauseTime,
                            found: Boolean(node)
                        }
                    });
                } else if (node.classList && node.classList.contains('ding-mark')) {
                    playQueue.push({
                        ding: true,
                        dingElement: node
                    });
                } else if (node.classList && node.classList.contains('text-with-settings')) {
                    // 带有自定义设置的文本
                    const textId = node.getAttribute('data-id');
                    const settings = textSettings.get(textId);
                    
                    if (settings) {
                        // 获取朗读次数，优先使用存储的设置中的repeat值
                        const repeatCount = settings.repeat || 1;
                        console.log(`处理文本朗读次数 - ID:${textId}, 内容:"${node.textContent.substring(0,20)}...", 次数:${repeatCount}`);
                        
                        // 查找该文本节点内部是否含有停顿标记或叮咚标记
                        const internalPauseMarks = node.querySelectorAll('.pause-mark');
                        const internalDingMarks = node.querySelectorAll('.ding-mark');

                        if (internalPauseMarks.length > 0 || internalDingMarks.length > 0) {
                            console.log(`检测到重复文本内部有${internalPauseMarks.length}个停顿标记, ${internalDingMarks.length}个叮咚标记`);
                            
                            // 创建一个临时容器来存储拆分后的文本和停顿
                            const tempDiv = document.createElement('div');
                            tempDiv.innerHTML = node.innerHTML;
                            
                            // 深度遍历节点，保持顺序
                            const internalNodes = [];
                            
                            function traverseInternal(subNode) {
                                if (subNode.nodeType === Node.TEXT_NODE) {
                                    if (subNode.textContent.trim()) {
                                        internalNodes.push(subNode);
                                    }
                                } else if (subNode.classList && (subNode.classList.contains('pause-mark') || subNode.classList.contains('ding-mark'))) {
                                    const cloned = subNode.cloneNode(true);
                                    internalNodes.push(cloned);
                                } else {
                                    // 处理子节点
                                    for (const child of subNode.childNodes) {
                                        traverseInternal(child);
                                    }
                                }
                            }

                            // 从临时容器开始遍历
                            traverseInternal(tempDiv);
                            
                            // 对于每次重复，添加所有内部节点到播放队列
                            for (let i = 0; i < repeatCount; i++) {
                                console.log(`添加第${i+1}/${repeatCount}次朗读，包含内部停顿`);
                                
                                for (const internalNode of internalNodes) {
                                    if (internalNode.nodeType === Node.TEXT_NODE) {
                                        // 文本节点使用当前设置朗读
                                        if (internalNode.textContent.trim()) {
                                            playQueue.push({
                                                text: internalNode.textContent,
                                                settings: settings
                                            });
                                        }
                                    } else if (internalNode.classList && internalNode.classList.contains('pause-mark')) {
                                        // 停顿标记
                                        const pauseTime = parseFloat(internalNode.getAttribute('data-pause') || '3');
                                        // 获取停顿标记的唯一标识符
                                        const pauseId = internalNode.getAttribute('data-pause-id');
                                        
                                        // 在实际DOM中查找对应的停顿元素
                                        let pauseElement = null;
                                        
                                        // 优先使用唯一标识符查找
                                        if (pauseId) {
                                            pauseElement = document.querySelector(`.pause-mark[data-pause-id="${pauseId}"]`);
                                        }
                                        
                                        // 如果没有找到，回退到旧的方法
                                        if (!pauseElement) {
                                            const pauseSelectors = textEditor.querySelectorAll('.pause-mark');
                                            
                                            // 遍历所有停顿元素，找到最接近的匹配
                                            for (const el of pauseSelectors) {
                                                if (parseFloat(el.getAttribute('data-pause') || '3') === pauseTime &&
                                                    el.classList.contains('pause-icon-only') === internalNode.classList.contains('pause-icon-only')) {
                                                    pauseElement = el;
                                                    // 如果在文本节点内部找到，那就是最精确的匹配
                                                    if (node.contains(el)) {
                                                        break;
                                                    }
                                                }
                                            }
                                        }
                                        
                                        playQueue.push({
                                            pause: pauseTime * 1000,
                                            pauseElement: pauseElement, // 使用找到的元素引用
                                            pauseInfo: { // 添加更多信息帮助调试
                                                id: pauseId,
                                                time: pauseTime,
                                                found: Boolean(pauseElement)
                                            }
                                        });
                                    } else if (internalNode.classList && internalNode.classList.contains('ding-mark')) {
                                        // 叮咚标记
                                        playQueue.push({ ding: true });
                                    } else if (internalNode.classList &&
                                               (internalNode.classList.contains('text-male') || 
                                                internalNode.classList.contains('text-female'))) {
                                        // 处理内部的性别设置节点
                                        if (internalNode.textContent.trim()) {
                                            // 创建节点特定的设置
                                            const nodeSettings = {...settings}; // 复制当前设置
                                            
                                            // 根据节点类名设置性别
                                            if (internalNode.classList.contains('text-male')) {
                                                nodeSettings.gender = 'male';
                                                // 查找对应语言的男声
                                                const maleVoices = findMatchingVoices(settings.lang, 'male');
                                                if (maleVoices.length > 0) {
                                                    nodeSettings.voice = maleVoices[0];
                                                }
                                            } else if (internalNode.classList.contains('text-female')) {
                                                nodeSettings.gender = 'female';
                                                // 查找对应语言的女声
                                                const femaleVoices = findMatchingVoices(settings.lang, 'female');
                                                if (femaleVoices.length > 0) {
                                                    nodeSettings.voice = femaleVoices[0];
                                                }
                                            }
                                            
                                            playQueue.push({
                                                text: internalNode.textContent,
                                                settings: nodeSettings
                                            });
                                            
                                            console.log(`添加带性别设置的文本: "${internalNode.textContent.substring(0,10)}...", 性别: ${nodeSettings.gender}`);
                                        }
                                    }
                                }
                                
                                // 在最后一次重复后不添加停顿
                                if (i < repeatCount - 1 && settings.pause > 0) {
                                    playQueue.push({
                                        pause: settings.pause * 1000
                                    });
                                }
                            }
                        } else {
                            // 如果内部没有停顿标记，保持原来的重复逻辑
                            // 将文本添加到播放队列，根据repeat次数添加多次
                            for (let i = 0; i < repeatCount; i++) {
                                console.log(`添加第${i+1}/${repeatCount}次朗读: "${node.textContent.substring(0,10)}..."`);
                                playQueue.push({
                                    text: node.textContent,
                                    settings: settings
                                });
                                
                                // 在最后一次重复后不添加停顿
                                if (i < repeatCount - 1 && settings.pause > 0) {
                                    playQueue.push({
                                        pause: settings.pause * 1000
                                    });
                                }
                            }
                        }
                    } else {
                        console.warn(`找不到ID为${textId}的文本设置信息`);
                        // 仍然使用默认设置朗读一次
                        const text = node.textContent;
                        const detectedLang = node.getAttribute('data-lang') || detectLanguage(text);
                        const gender = node.getAttribute('data-gender') || 'all';
                        
                        // 查找合适的语音
                        let voiceIndex;
                        if (detectedLang === 'zh') {
                            voiceIndex = zhVoiceSelect.value;
                        } else {
                            voiceIndex = enVoiceSelect.value;
                        }
                        
                        playQueue.push({
                            text: text,
                            settings: {
                                voice: voices[voiceIndex],
                                rate: parseFloat(speedRange.value),
                                pause: 0,
                                repeat: 1,
                                lang: detectedLang,
                                gender: gender
                            }
                        });
                    }
                }
            }
        }
        
        // 开始播放队列
        isPlaying = true;
        console.log('开始播放，队列长度:', playQueue.length);
        playNextInQueue(playQueue, 0);
    });
    
    // 播放队列中的下一项
    function playNextInQueue(queue, index) {
        // 如果已经不处于播放状态或强制停止标志已设置，直接返回
        if (!isPlaying || forceStop) {
            console.log('播放已停止，中断队列播放');
            return;
        }
        
        if (index >= queue.length) {
            isPlaying = false;
            console.log('播放完成');
            return;
        }
        
        const item = queue[index];
        console.log(`播放队列项 ${index+1}/${queue.length}:`, item.pause ? `停顿${item.pause/1000}秒` : `文本"${item.text?.substring(0,20) || ''}..."`);
        
        // 移除之前可能的活动状态标记
        document.querySelectorAll('.pause-mark.active').forEach(el => {
            el.classList.remove('active');
        });
        document.querySelectorAll('.ding-mark.active').forEach(el => {
            el.classList.remove('active');
        });

        if (item.ding) {
            // 播放叮咚声
            if (item.dingElement) {
                item.dingElement.classList.add('active');
                item.dingElement.scrollIntoView({behavior: 'smooth', block: 'center'});
            }
            playDingSound().then(() => {
                if (item.dingElement) item.dingElement.classList.remove('active');
                playNextInQueue(queue, index + 1);
            });
        } else if (item.pause) {
            // 如果是停顿项
            console.log(`执行停顿: ${item.pause}毫秒`);
            
            // 尝试找到对应的停顿元素：先使用已有引用，如果没有则使用pauseInfo尝试查找
            let pauseElement = item.pauseElement;
            
            // 如果pauseInfo中有ID，但没有找到元素，尝试再次查找
            if (!pauseElement && item.pauseInfo && item.pauseInfo.id) {
                pauseElement = document.querySelector(`.pause-mark[data-pause-id="${item.pauseInfo.id}"]`);
                console.log(`通过ID重新查找停顿元素: ${item.pauseInfo.id}, 结果: ${Boolean(pauseElement)}`);
            }
            
            // 如果找到了停顿元素，添加活动状态
            if (pauseElement) {
                pauseElement.classList.add('active');
                // 滚动到停顿元素
                pauseElement.scrollIntoView({behavior: 'smooth', block: 'center'});
            }
            
            // 查看是否是图标模式的停顿
            const isIconOnly = pauseElement && pauseElement.classList.contains('pause-icon-only');
            
            // 显示停顿反馈 - 添加视觉反馈
            const pauseIndicator = document.createElement('div');
            pauseIndicator.className = 'pause-indicator';
            pauseIndicator.textContent = `停顿 ${item.pause/1000} 秒`;

            // 如果是自定义时间，显示不同颜色
            if (item.pause/1000 !== 3) {
                pauseIndicator.classList.add('custom-pause');
            }

            document.body.appendChild(pauseIndicator);
            
            const timeoutId = setTimeout(() => {
                console.log(`停顿结束，继续播放下一项 (${index + 1})`);
                
                // 移除停顿指示器
                if (document.body.contains(pauseIndicator)) {
                    document.body.removeChild(pauseIndicator);
                }
                
                // 移除活动状态
                if (pauseElement) {
                    pauseElement.classList.remove('active');
                }
                
                playNextInQueue(queue, index + 1);
            }, item.pause);
            
            // 存储计时器ID，以便停止时清除
            if (!window.audioTimeouts) {
                window.audioTimeouts = [];
            }
            window.audioTimeouts.push(timeoutId);
        } else {
            // 如果是文本项
            const utterance = new SpeechSynthesisUtterance(item.text);
            
            // 确保voice属性有效，如果无效则回退到默认值
            if (item.settings.voice && typeof item.settings.voice === 'object' && item.settings.voice.voiceURI) {
                utterance.voice = item.settings.voice;
                console.log(`使用预设语音: ${utterance.voice.name}, 语言: ${item.settings.lang}, 性别: ${item.settings.gender || '未指定'}`);
            } else {
                // 如果voice无效或不完整，根据语言和性别选择合适的语音
                const lang = item.settings.lang || 'zh';
                const gender = item.settings.gender || 'all';
                
                console.log(`尝试匹配语音 - 语言: ${lang}, 性别: ${gender}`);
                
                // 查找精确匹配的语音
                let matchingVoices = findMatchingVoices(lang, gender);
                
                // 如果没有找到合适的语音，尝试降级策略
                if (matchingVoices.length === 0) {
                    console.warn(`未找到完全匹配的${lang === 'zh' ? '中文' : '英文'}${gender}语音，尝试找替代方案`);
                    
                    // 降级为任何性别
                    matchingVoices = findMatchingVoices(lang, 'all');
                    
                    // 如果还是没有，尝试使用另一种语言的朗读者
                    if (matchingVoices.length === 0) {
                        console.warn(`未找到任何${lang === 'zh' ? '中文' : '英文'}语音，尝试使用${lang === 'zh' ? '英文' : '中文'}语音`);
                        // 如果找不到当前语言的朗读者，尝试使用另一种语言的朗读者
                        const alternateLang = lang === 'zh' ? 'en' : 'zh';
                        matchingVoices = findMatchingVoices(alternateLang, 'all');
                        
                        // 如果仍然没有找到，使用任何中文或英文语音
                        if (matchingVoices.length === 0) {
                            console.warn(`未找到任何可用的中文或英文语音，使用浏览器默认语音`);
                            // 我们这里不再使用voices，而是让浏览器选择默认语音
                            matchingVoices = [];
                        }
                    }
                }
                
                if (matchingVoices.length > 0) {
                    utterance.voice = matchingVoices[0]; // 使用第一个匹配的语音
                    console.log(`选择到的语音: ${utterance.voice.name}, 检测到的性别: ${getVoiceGender(utterance.voice)}`);
                } else {
                    console.warn(`未找到任何可用语音，使用浏览器默认语音`);
                }
            }
            
            utterance.rate = item.settings.rate;
            
            // 设置语言
            if (item.settings.lang) {
                utterance.lang = item.settings.lang === 'zh' ? 'zh-CN' : 'en-US';
            }
            
            utterance.onend = function() {
                // 确保在回调执行时仍然是播放状态
                if (isPlaying) {
                    playNextInQueue(queue, index + 1);
                } else {
                    console.log('播放已停止，忽略onend回调');
                }
            };
            
            utterance.onerror = function(event) {
                console.error('SpeechSynthesisUtterance error', event);
                // 确保在回调执行时仍然是播放状态
                if (isPlaying) {
                    playNextInQueue(queue, index + 1);
                } else {
                    console.log('播放已停止，忽略onerror回调');
                }
            };
            
            currentUtterance = utterance;
            synth.speak(utterance);
        }
    }
    
    // 辅助函数：根据语言和性别查找匹配的语音
    function findMatchingVoices(lang, gender) {
        // 构建正则表达式
        const langRegex = lang === 'zh' ? /zh|chinese|cmn/i : /en|english/i;
        
        return voices.filter(voice => {
            // 检查语言匹配
            const isLangMatch = langRegex.test(voice.lang) || langRegex.test(voice.name);
            if (!isLangMatch) return false;
            
            // 如果不需要匹配性别，返回所有语言匹配的语音
            if (gender === 'all') return true;
            
            // 获取语音的性别
            const voiceGender = getVoiceGender(voice);
            
            // 返回性别匹配的语音
            return voiceGender === gender;
        });
    }
    
    // 辅助函数：获取语音的性别
    function getVoiceGender(voice) {
        if (!voice) return 'unknown';
        
        const voiceName = voice.name.toLowerCase();
        
        // 检测是否为Edge浏览器的Online语音
        const isOnlineVoice = voiceName.includes('microsoft') && voiceName.includes('online');
        
        // 1. 针对Edge浏览器的Online语音进行特殊处理
        if (isOnlineVoice) {
            // 逐个匹配已知的Online语音
            for (const [name, gender] of Object.entries(knownVoiceGenders)) {
                if (voiceName.includes(name)) {
                    console.log(`匹配到Online语音: ${voice.name}, 性别: ${gender}`);
                    return gender;
                }
            }
            
            // 如果没有直接匹配，尝试从名称提取性别信息
            const namePart = voiceName.replace('microsoft', '').replace('online', '').replace('multilingual', '').trim();
            
            // 使用名称关键词判断性别
            const maleNames = /andrew|brian|christopher|eric|guy|yunxi|yunjian|xiaofeng|yunyang/i;
            const femaleNames = /ava|emma|michelle|aria|xiaoyi|xiaoxiao|xiaorui|xiaomo|xiaoyu/i;
            
            if (maleNames.test(namePart)) return 'male';
            if (femaleNames.test(namePart)) return 'female';
        }
        
        // 2. 常规检查已知语音的性别
        for (const [name, gender] of Object.entries(knownVoiceGenders)) {
            if (voiceName.includes(name)) {
                return gender;
            }
        }
        
        // 3. 使用关键词检测
        const maleRegex = /male|man|guy|boy|david|eric|mike|thomas|william|richard|robert|john|james|michael|george|andrew|brian|christopher|ryan/i;
        const femaleRegex = /female|woman|girl|lady|mary|jennifer|linda|susan|karen|nancy|lisa|betty|sandra|jenny|aria|zira|catherine|elizabeth|emma|ava|michelle|sonia/i;
        const chineseMaleNames = /yunxi|yunjian|xiaofeng|bowen|yunyang|yunhao|yunze/i;
        const chineseFemaleNames = /xiaoxiao|xiaorui|xiaomei|xiaomo|xiaoqiu|xiaoyi|xiaoyu|huihui|yaoyao|kangkang/i;
        
        if (maleRegex.test(voiceName) || chineseMaleNames.test(voiceName)) {
            return 'male';
        }
        
        if (femaleRegex.test(voiceName) || chineseFemaleNames.test(voiceName)) {
            return 'female';
        }
        
        return 'unknown';
    }
    
    // 停止按钮事件
    stopBtn.addEventListener('click', function() {
        console.log('点击停止按钮，正在停止所有播放...');
        
        // 设置强制停止标志
        forceStop = true;
        
        // 确保取消所有语音合成
        if (synth) {
            try {
                synth.cancel();
                // 某些浏览器可能需要连续多次调用cancel来确保停止
                setTimeout(() => {
                    synth.cancel();
                }, 50);
            } catch (err) {
                console.error('取消语音合成时出错:', err);
            }
        }
        
        // 清除所有定时器
        if (window.audioTimeouts && window.audioTimeouts.length > 0) {
            console.log(`清除${window.audioTimeouts.length}个待执行的定时器`);
            window.audioTimeouts.forEach(timeoutId => {
                clearTimeout(timeoutId);
            });
            window.audioTimeouts = [];
        }
        
        // 清除当前发声
        currentUtterance = null;
        
        // 移除所有活动停顿状态
        document.querySelectorAll('.pause-mark.active').forEach(el => {
            el.classList.remove('active');
        });
        
        // 清除所有停顿指示器
        document.querySelectorAll('.pause-indicator').forEach(el => {
            if (document.body.contains(el)) {
                document.body.removeChild(el);
            }
        });
        
        // 重置状态
        isPlaying = false;
        
        // 尝试在一段延迟后再次调用cancel，以防某些浏览器的语音引擎延迟响应
        setTimeout(() => {
            synth.cancel();
            // 延迟后重置强制停止标志
            forceStop = false;
            console.log('二次停止确认：已停止所有音频播放');
        }, 100);
        
        console.log('已停止所有音频播放');
    });
    
    // 清除按钮事件
    clearBtn.addEventListener('click', function() {
        // 获取当前选择
        const selection = window.getSelection();
        
        // 如果没有选择任何文本，提示用户并返回
        if (selection.rangeCount === 0 || selection.toString().trim() === '') {
            alert('请先选择要清除设置的文本');
            return;
        }
        
        const range = selection.getRangeAt(0);
        
        // 获取选中范围内容的副本
        const tempDiv = document.createElement('div');
        tempDiv.appendChild(range.cloneContents());
        
        // 查找所有已经设置过的文本元素
        const existingSettings = tempDiv.querySelectorAll('.text-with-settings');
        
        // 检查选区是否已经在text-with-settings元素内部
        let singleExistingSpan = null;
        let closestSettingsParent = range.commonAncestorContainer;
        
        // 如果选择的是文本节点，则查找父元素
        if (closestSettingsParent.nodeType === Node.TEXT_NODE) {
            closestSettingsParent = closestSettingsParent.parentElement;
        }
        
        // 检查是否在已有设置元素内或者是已有设置元素
        while (closestSettingsParent && closestSettingsParent !== textEditor) {
            if (closestSettingsParent.classList && closestSettingsParent.classList.contains('text-with-settings')) {
                singleExistingSpan = closestSettingsParent;
                break;
            }
            closestSettingsParent = closestSettingsParent.parentElement;
        }
        
        // 判断处理模式：单个已设置元素、多个已设置元素
        const isSingleExisting = singleExistingSpan !== null;
        const isMultipleExisting = !isSingleExisting && existingSettings.length > 0;
        
        // 如果选中的范围不包含任何已设置的文本，提示用户并返回
        if (!isSingleExisting && !isMultipleExisting) {
            alert('选中的文本没有应用设置，无需清除');
            return;
        }
        
        // 收集需要清除设置的元素
        let elementsToProcess = [];
        
        if (isSingleExisting) {
            // 如果是单个已设置元素
            elementsToProcess = [singleExistingSpan];
        } else if (isMultipleExisting) {
            // 如果选中范围包含多个已设置元素
            elementsToProcess = [];
            existingSettings.forEach(el => {
                const textId = el.getAttribute('data-id');
                if (textId) {
                    const realElement = textEditor.querySelector(`.text-with-settings[data-id="${textId}"]`);
                    if (realElement) {
                        elementsToProcess.push(realElement);
                    }
                }
            });
        }
        
        // 清除已设置元素的设置
        if (elementsToProcess.length > 0) {
            // 是否需要停止播放
            let needToStopPlaying = false;
            
            // 对每个元素进行处理
            elementsToProcess.forEach(element => {
                const textId = element.getAttribute('data-id');
                const originalText = element.textContent;
                
                // 检查是否有音频正在播放
                if (isPlaying && textSettings.has(textId)) {
                    needToStopPlaying = true;
                }
                
                // 从设置映射中删除这个文本的设置
                if (textId) {
                    textSettings.delete(textId);
                }
                
                // 创建一个新的文本节点替换已设置的元素
                const textNode = document.createTextNode(originalText);
                element.parentNode.replaceChild(textNode, element);
            });
            
            // 如果有音频正在播放，停止播放
            if (needToStopPlaying) {
                stopBtn.click();
            }
            
            // 清除选择
            selection.removeAllRanges();
            
            console.log(`已清除选中的${elementsToProcess.length}个文本设置`);
        }
    });
    
    // 监听编辑器中的点击事件，处理对已设置的文本片段的点击
    textEditor.addEventListener('click', function(e) {
        // 检查是否点击了暂停标记的删除按钮
        if (e.target.classList.contains('delete-pause')) {
            // 找到父元素（暂停标记）并移除
            const pauseMark = e.target.closest('.pause-mark');
            if (pauseMark) {
                pauseMark.parentNode.removeChild(pauseMark);
            }
        }
    });
    
    // 添加事件监听器
    setRepeatBtn.addEventListener('click', openSetRepeatCountDialog);
    
    // 设置朗读次数
    function openSetRepeatCountDialog(e, existingElements = null) {
        let elements = existingElements;

        // 如果没有提供元素，则使用当前选择
        if (!elements) {
            const selection = window.getSelection();

            if (selection.rangeCount === 0 || selection.toString().trim() === '') {
                alert('请先选择文本再设置朗读次数');
                return;
            }

            const range = selection.getRangeAt(0);
            const selectedText = selection.toString();

            // 获取选中范围的所有子元素
            const tempDiv = document.createElement('div');
            tempDiv.appendChild(range.cloneContents());

            // 查找所有已经设置过的文本
            const existingSettings = tempDiv.querySelectorAll('.text-with-settings');

            // 检查选区是否已经在text-with-settings元素内部
            let singleExistingSpan = null;
            let closestSettingsParent = range.commonAncestorContainer;

            if (closestSettingsParent.nodeType === Node.TEXT_NODE) {
                closestSettingsParent = closestSettingsParent.parentElement;
            }

            while (closestSettingsParent && closestSettingsParent !== textEditor) {
                if (closestSettingsParent.classList && closestSettingsParent.classList.contains('text-with-settings')) {
                    singleExistingSpan = closestSettingsParent;
                    break;
                }
                closestSettingsParent = closestSettingsParent.parentElement;
            }

            const isSingleExisting = singleExistingSpan !== null;
            const isMultipleExisting = !isSingleExisting && existingSettings.length > 0;

            if (isSingleExisting) {
                elements = [singleExistingSpan];
            } else if (isMultipleExisting) {
                elements = [];
                existingSettings.forEach(el => {
                    const textId = el.getAttribute('data-id');
                    if (textId) {
                        const realElement = textEditor.querySelector(`.text-with-settings[data-id="${textId}"]`);
                        if (realElement) {
                            elements.push(realElement);
                        }
                    }
                });
            }
        }

        // 从输入框读取朗读次数
        let times = parseInt(repeatInput.value);
        if (isNaN(times) || times < 1) times = 1;
        if (times > 10) times = 10;
        repeatInput.value = times;

        // 如果没有找到任何已设置的元素，则创建新的设置
        if (!elements || elements.length === 0) {
            const selection = window.getSelection();
            if (selection.rangeCount === 0) {
                alert('请先选择文本再设置朗读次数');
                return;
            }

            const range = selection.getRangeAt(0);
            const selectedText = selection.toString();

            // 使用当前激活的语言标签
            const activeTabLang = document.querySelector('.lang-tab.active').getAttribute('data-lang');
            const detectedLang = activeTabLang;

            const span = document.createElement('span');

            let voiceIndex;
            let gender;
            if (detectedLang === 'zh') {
                voiceIndex = zhVoiceSelect.value;
                gender = zhGender.value;
            } else {
                voiceIndex = enVoiceSelect.value;
                gender = enGender.value;
            }

            if (gender === 'male') {
                span.className = `text-with-settings text-${detectedLang} text-male`;
            } else if (gender === 'female') {
                span.className = `text-with-settings text-${detectedLang} text-female`;
            } else {
                span.className = `text-with-settings text-${detectedLang}`;
            }

            span.textContent = selectedText;

            const textId = generateId();
            span.setAttribute('data-id', textId);
            span.setAttribute('data-lang', detectedLang);
            if (times > 1) {
                span.setAttribute('data-repeat', times.toString());
            }
            span.setAttribute('data-gender', gender);

            const selectedVoice = voices[voiceIndex];

            textSettings.set(textId, {
                text: selectedText,
                voice: selectedVoice,
                lang: detectedLang,
                gender: gender,
                rate: parseFloat(speedRange.value),
                repeat: times
            });

            range.deleteContents();
            range.insertNode(span);

            selection.removeAllRanges();
            return;
        }

        // 处理已有设置元素的情况：直接应用输入框中的次数
        // 更新所有选定元素的设置
        elements.forEach(element => {
            const textId = element.getAttribute('data-id');
            const settings = textSettings.get(textId);

            if (settings) {
                settings.repeat = times;

                if (times > 1) {
                    element.setAttribute('data-repeat', times.toString());
                } else {
                    element.removeAttribute('data-repeat');
                }
            }
        });

        // 如果是从选择调用的，清除选择
        if (!existingElements) {
            window.getSelection().removeAllRanges();
        }
    }
    
    // 确保粘贴文本时保持纯文本格式
    textEditor.addEventListener('paste', function(e) {
        // 阻止默认粘贴行为
        e.preventDefault();
        
        // 获取粘贴的文本
        const text = (e.clipboardData || window.clipboardData).getData('text');
        
        // 如果文本为空，不处理
        if (!text.trim()) return;
        
        // 插入纯文本
        document.execCommand('insertText', false, text);
    });
    
    // 确保Enter键正常工作
    textEditor.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
            // 在纯文本模式下，不阻止默认的Enter行为
            // 默认行为会自动添加换行
        }
    });

    // ===== MP3 导出功能 =====
    const EXPORT_SERVER_URL = 'http://localhost:5000';

    // 检测服务器是否可用
    function checkExportServer() {
        fetch(EXPORT_SERVER_URL + '/api/health')
            .then(res => {
                if (res.ok) {
                    exportMp3Btn.style.display = '';
                    exportMp3Btn.title = '导出MP3';
                } else {
                    exportMp3Btn.style.display = 'none';
                }
            })
            .catch(() => {
                exportMp3Btn.style.display = 'none';
            });
    }
    checkExportServer();
    setInterval(checkExportServer, 30000);

    // 构建 text segment 时的辅助函数，附带 edge-tts 语音名
    function makeTextSegment(text, lang, gender, rate, browserVoice) {
        const seg = {
            type: 'text',
            text: text,
            lang: lang,
            gender: gender === 'all' ? 'female' : gender,
            rate: rate
        };
        // 尝试映射到 edge-tts 精确语音名
        if (browserVoice && browserVoice.name) {
            const edgeName = findEdgeVoiceName(browserVoice.name);
            if (edgeName) seg.voice = edgeName;
        }
        return seg;
    }

    // 获取当前选中的浏览器语音对象
    function getSelectedBrowserVoice(lang) {
        const voiceSelect = lang === 'zh' ? zhVoiceSelect : enVoiceSelect;
        const idx = voiceSelect.value;
        return voices[idx] || null;
    }

    // 构建导出用的 JSON payload（复用播放队列的遍历逻辑，但输出可序列化数据）
    function buildExportPayload() {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = textEditor.innerHTML;

        const segments = [];

        const textWithSettings = tempDiv.querySelectorAll('.text-with-settings');
        const pauseMarks = tempDiv.querySelectorAll('.pause-mark');
        const dingMarks = tempDiv.querySelectorAll('.ding-mark');

        if (textWithSettings.length === 0 && pauseMarks.length === 0 && dingMarks.length === 0) {
            const text = tempDiv.textContent.trim();
            if (!text) return null;

            const detectedLang = detectLanguage(text);
            const effectiveLang = detectedLang === 'en' && enAccent.value === 'gb' ? 'en-gb' : detectedLang;
            const gender = detectedLang === 'zh' ? zhGender.value : enGender.value;
            const browserVoice = getSelectedBrowserVoice(detectedLang);
            segments.push(makeTextSegment(text, effectiveLang, gender, parseFloat(speedRange.value), browserVoice));
        } else {
            const sortedNodes = [];

            function traverse(node) {
                if (node.nodeType === Node.TEXT_NODE) {
                    if (node.textContent.trim()) {
                        sortedNodes.push(node);
                    }
                } else if (node.classList && node.classList.contains('text-with-settings')) {
                    sortedNodes.push(node);
                } else if (node.classList && node.classList.contains('pause-mark')) {
                    sortedNodes.push(node);
                } else if (node.classList && node.classList.contains('ding-mark')) {
                    sortedNodes.push(node);
                } else {
                    for (const child of node.childNodes) {
                        traverse(child);
                    }
                }
            }

            traverse(tempDiv);

            for (const node of sortedNodes) {
                if (node.nodeType === Node.TEXT_NODE) {
                    const text = node.textContent.trim();
                    if (!text) continue;

                    const detectedLang = detectLanguage(text);
                    const effectiveLang = detectedLang === 'en' && enAccent.value === 'gb' ? 'en-gb' : detectedLang;
                    const gender = detectedLang === 'zh' ? zhGender.value : enGender.value;
                    const browserVoice = getSelectedBrowserVoice(detectedLang);
                    segments.push(makeTextSegment(text, effectiveLang, gender, parseFloat(speedRange.value), browserVoice));

                } else if (node.classList && node.classList.contains('pause-mark')) {
                    const pauseTime = parseFloat(node.getAttribute('data-pause') || '3');
                    segments.push({
                        type: 'pause',
                        duration_ms: pauseTime * 1000
                    });

                } else if (node.classList && node.classList.contains('ding-mark')) {
                    segments.push({ type: 'ding' });

                } else if (node.classList && node.classList.contains('text-with-settings')) {
                    const textId = node.getAttribute('data-id');
                    const settings = textSettings.get(textId);

                    if (settings) {
                        const repeatCount = settings.repeat || 1;
                        const gender = settings.gender === 'all' ? 'female' : settings.gender;

                        const internalPauseMarks = node.querySelectorAll('.pause-mark');
                        const internalDingMarks = node.querySelectorAll('.ding-mark');

                        if (internalPauseMarks.length > 0 || internalDingMarks.length > 0) {
                            const innerDiv = document.createElement('div');
                            innerDiv.innerHTML = node.innerHTML;

                            const internalNodes = [];
                            function traverseInternal(subNode) {
                                if (subNode.nodeType === Node.TEXT_NODE) {
                                    if (subNode.textContent.trim()) {
                                        internalNodes.push(subNode);
                                    }
                                } else if (subNode.classList && (subNode.classList.contains('pause-mark') || subNode.classList.contains('ding-mark'))) {
                                    internalNodes.push(subNode);
                                } else {
                                    for (const child of subNode.childNodes) {
                                        traverseInternal(child);
                                    }
                                }
                            }
                            traverseInternal(innerDiv);

                            for (let i = 0; i < repeatCount; i++) {
                                for (const internalNode of internalNodes) {
                                    if (internalNode.nodeType === Node.TEXT_NODE) {
                                        const t = internalNode.textContent.trim();
                                        if (t) {
                                            segments.push(makeTextSegment(t, settings.lang, gender, settings.rate, settings.voice));
                                        }
                                    } else if (internalNode.classList && internalNode.classList.contains('pause-mark')) {
                                        const pt = parseFloat(internalNode.getAttribute('data-pause') || '3');
                                        segments.push({ type: 'pause', duration_ms: pt * 1000 });
                                    } else if (internalNode.classList && internalNode.classList.contains('ding-mark')) {
                                        segments.push({ type: 'ding' });
                                    }
                                }
                                if (i < repeatCount - 1 && settings.pause > 0) {
                                    segments.push({ type: 'pause', duration_ms: settings.pause * 1000 });
                                }
                            }
                        } else {
                            for (let i = 0; i < repeatCount; i++) {
                                segments.push(makeTextSegment(node.textContent, settings.lang, gender, settings.rate, settings.voice));
                                if (i < repeatCount - 1 && settings.pause > 0) {
                                    segments.push({ type: 'pause', duration_ms: settings.pause * 1000 });
                                }
                            }
                        }
                    } else {
                        // 提取纯文本（排除叮咚标记的文字）
                        const tempClone = node.cloneNode(true);
                        tempClone.querySelectorAll('.ding-mark').forEach(d => d.remove());
                        const text = tempClone.textContent.trim();
                        if (text) {
                            const detectedLang = node.getAttribute('data-lang') || detectLanguage(text);
                            const gender = node.getAttribute('data-gender') || 'female';
                            const browserVoice = getSelectedBrowserVoice(detectedLang);
                            segments.push(makeTextSegment(text, detectedLang, gender, parseFloat(speedRange.value), browserVoice));
                        }
                        // 添加叮咚声段
                        node.querySelectorAll('.ding-mark').forEach(() => {
                            segments.push({ type: 'ding' });
                        });
                    }
                }
            }
        }

        return segments.length > 0 ? { segments } : null;
    }

    // 显示/隐藏导出进度遮罩
    function showExportOverlay() {
        const overlay = document.createElement('div');
        overlay.className = 'export-overlay';
        overlay.id = 'exportOverlay';
        overlay.innerHTML = `
            <div class="export-modal">
                <p>正在生成MP3，请稍候...</p>
                <div class="export-progress">
                    <div class="export-progress-bar"></div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
    }

    function hideExportOverlay() {
        const overlay = document.getElementById('exportOverlay');
        if (overlay) overlay.remove();
    }

    // 导出 MP3
    function exportMp3() {
        if (!textEditor.textContent.trim()) {
            alert('请先输入文本再导出');
            return;
        }

        const payload = buildExportPayload();
        if (!payload) {
            alert('没有可导出的内容');
            return;
        }

        showExportOverlay();

        fetch(EXPORT_SERVER_URL + '/api/export', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        })
        .then(res => {
            if (!res.ok) {
                return res.json().then(err => { throw new Error(err.error || '导出失败'); });
            }
            return res.blob();
        })
        .then(blob => {
            hideExportOverlay();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'listening_audio.mp3';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        })
        .catch(err => {
            hideExportOverlay();
            alert('导出MP3失败: ' + err.message);
        });
    }

    exportMp3Btn.addEventListener('click', exportMp3);
}); 