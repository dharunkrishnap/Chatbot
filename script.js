document.addEventListener('DOMContentLoaded', () => {
    const sidebar = document.getElementById('sidebar');
    const sidebarOverlay = document.getElementById('sidebarOverlay');
    const openSidebarBtn = document.getElementById('openSidebarBtn');
    const closeSidebarBtn = document.getElementById('closeSidebarBtn');
    const messageInput = document.getElementById('messageInput');
    const sendBtn = document.getElementById('sendBtn');
    const chatContainer = document.getElementById('chatContainer');
    const welcomeScreen = document.getElementById('welcomeScreen');
    const messagesList = document.getElementById('messagesList');
    const apiKeyInput = document.getElementById('apiKeyInput');
    const historyList = document.getElementById('chatHistoryList');

    // Conversation Memory Array + Persistent ID
    let chatHistory = [];
    let currentChatId = null;

    // Sidebar Toggle
    const openSidebar = () => {
        sidebar.classList.add('open');
        sidebarOverlay.classList.add('show');
    };
    const closeSidebar = () => {
        sidebar.classList.remove('open');
        sidebarOverlay.classList.remove('show');
    };

    openSidebarBtn.addEventListener('click', openSidebar);
    closeSidebarBtn.addEventListener('click', closeSidebar);
    sidebarOverlay.addEventListener('click', closeSidebar);

    // API Key Management
    if (localStorage.getItem('geminiApiKey')) {
        apiKeyInput.value = localStorage.getItem('geminiApiKey');
    }
    apiKeyInput.addEventListener('input', () => {
        localStorage.setItem('geminiApiKey', apiKeyInput.value.trim());
    });

    // Auto-resize textarea
    messageInput.addEventListener('input', function() {
        this.style.height = 'auto';
        this.style.height = Math.min(this.scrollHeight, 200) + 'px';
        
        if (this.value.trim().length > 0) {
            sendBtn.disabled = false;
        } else {
            sendBtn.disabled = true;
        }
    });

    // Basic format Markdown
    const formatMessageText = (text) => {
        let formatted = text.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');
        formatted = formatted.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        formatted = formatted.replace(/\*(.*?)\*/g, '<em>$1</em>');
        formatted = formatted.replace(/\[(.*?)\]\((.*?)\)/g, '<a href="$2" target="_blank" style="color:var(--accent)">$1</a>');
        formatted = formatted.split('<pre>').map((part, i) => {
            if (i === 0) return part.replace(/\n/g, '<br>');
            const sub = part.split('</pre>');
            sub[1] = sub[1] ? sub[1].replace(/\n/g, '<br>') : '';
            return sub.join('</pre>');
        }).join('<pre>');
        return formatted;
    };

    // DOM Rendering function
    const addMessageToDOM = (text, isUser = false) => {
        if (welcomeScreen.style.display !== 'none') {
            welcomeScreen.style.display = 'none';
        }

        const messageEl = document.createElement('div');
        messageEl.className = `message ${isUser ? 'user' : 'bot'}`;

        const avatarIcon = isUser ? '' : `
            <div class="message-avatar">
                <i class="ph-fill ph-sparkle"></i>
            </div>
        `;

        messageEl.innerHTML = `
            ${avatarIcon}
            <div class="message-content">
                ${formatMessageText(text)}
            </div>
        `;

        messagesList.appendChild(messageEl);
        scrollToBottom();
    };

    const showTypingIndicator = () => {
        const indicatorEl = document.createElement('div');
        indicatorEl.className = 'message bot typing-message';
        indicatorEl.id = 'typingIndicator';
        indicatorEl.innerHTML = `
            <div class="message-avatar">
                <i class="ph-fill ph-sparkle"></i>
            </div>
            <div class="message-content">
                <div class="typing-indicator">
                    <div class="dot"></div>
                    <div class="dot"></div>
                    <div class="dot"></div>
                </div>
            </div>
        `;
        messagesList.appendChild(indicatorEl);
        scrollToBottom();
    };

    const removeTypingIndicator = () => {
        const indicator = document.getElementById('typingIndicator');
        if (indicator) indicator.remove();
    };

    const scrollToBottom = () => {
        chatContainer.scrollTo({
            top: chatContainer.scrollHeight,
            behavior: 'smooth'
        });
    };

    // Chat History Management (localStorage)
    const loadHistorySidebar = () => {
        if (!historyList) return;
        const savedChats = JSON.parse(localStorage.getItem('geminiChats') || '[]');
        
        historyList.innerHTML = '<div class="history-label">Previous Chats</div>';
        
        if (savedChats.length === 0) {
            historyList.innerHTML += '<div class="history-label" style="text-transform:none; font-weight:normal;">No history yet.</div>';
            return;
        }
        
        savedChats.forEach(chat => {
            const btn = document.createElement('button');
            btn.className = `history-item ${chat.id === currentChatId ? 'active' : ''}`;
            btn.innerHTML = `<span>${chat.title}</span>`;
            
            // Re-load the chat memory on click
            btn.addEventListener('click', () => {
                currentChatId = chat.id;
                chatHistory = [...chat.messages];
                
                messagesList.innerHTML = '';
                welcomeScreen.style.display = 'none';
                
                chatHistory.forEach(msg => {
                    addMessageToDOM(msg.parts[0].text, msg.role === 'user');
                });
                
                loadHistorySidebar();
                if (window.innerWidth <= 768) closeSidebar();
            });
            historyList.appendChild(btn);
        });
    };

    const saveCurrentChat = () => {
        if (chatHistory.length === 0) return;
        let savedChats = JSON.parse(localStorage.getItem('geminiChats') || '[]');
        
        if (!currentChatId) {
            currentChatId = Date.now().toString();
            const firstMsg = chatHistory[0].parts[0].text;
            const title = firstMsg.length > 25 ? firstMsg.substring(0, 25) + '...' : firstMsg;
            savedChats.unshift({ id: currentChatId, title: title, messages: chatHistory });
        } else {
            const index = savedChats.findIndex(c => c.id === currentChatId);
            if (index > -1) {
                savedChats[index].messages = chatHistory;
            }
        }
        localStorage.setItem('geminiChats', JSON.stringify(savedChats));
        loadHistorySidebar();
    };

    // Load initial sidebar history on boot
    loadHistorySidebar();

    // Make network request to AI API
    const getBestModelEndpoint = async (apiKey) => {
        try {
            const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
            const listData = await listRes.json();
            
            if (listData.models && listData.models.length > 0) {
                const candidates = listData.models.filter(m => 
                    m.supportedGenerationMethods && 
                    m.supportedGenerationMethods.includes('generateContent') &&
                    m.name.includes('gemini')
                );
                
                if (candidates.length > 0) {
                    let bestModel = candidates.find(m => m.name === 'models/gemini-1.5-flash') ||
                                    candidates.find(m => m.name === 'models/gemini-pro') ||
                                    candidates[0];
                    return `https://generativelanguage.googleapis.com/v1beta/${bestModel.name}:generateContent?key=${apiKey}`;
                }
            }
        } catch(e) { console.warn("Failed to list models", e); }
        return `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;
    };

    const handleSend = async () => {
        const text = messageInput.value.trim();
        if (!text) return;

        const apiKey = apiKeyInput.value.trim();
        messageInput.value = '';
        messageInput.style.height = 'auto';
        sendBtn.disabled = true;

        addMessageToDOM(text, true);
        chatHistory.push({ role: "user", parts: [{ text: text }] });
        saveCurrentChat(); // Save user message immediately!

        if (!apiKey) {
            setTimeout(() => {
                chatHistory.pop();
                saveCurrentChat(); // Re-save to remove bad memory
                addMessageToDOM("⚠️ **Error**: Please enter your free Google Gemini API Key in the sidebar input box to get real answers.", false);
            }, 600);
            return;
        }

        showTypingIndicator();

        try {
            const apiEndpoint = await getBestModelEndpoint(apiKey);
            const response = await fetch(apiEndpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ contents: chatHistory })
            });
            const data = await response.json();
            removeTypingIndicator();

            if (data.error) {
                addMessageToDOM(`API Error: ${data.error.message}`, false);
                chatHistory.pop();
                saveCurrentChat();
            } else if (data.candidates && data.candidates.length > 0) {
                const aiText = data.candidates[0].content.parts[0].text;
                chatHistory.push({ role: "model", parts: [{ text: aiText }] });
                addMessageToDOM(aiText, false);
                saveCurrentChat(); // Save AI response!
            } else {
                addMessageToDOM("Error: Unexpected response format from API.", false);
                chatHistory.pop();
                saveCurrentChat();
            }
        } catch (error) {
            removeTypingIndicator();
            chatHistory.pop();
            saveCurrentChat();
            addMessageToDOM(`Connection Error: ${error.message}.`, false);
        }
    };

    sendBtn.addEventListener('click', handleSend);
    messageInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    });

    // Share button implementation
    const shareBtn = document.querySelector('button[aria-label="Share"]');
    if (shareBtn) {
        shareBtn.addEventListener('click', async () => {
            if (chatHistory.length === 0) {
                alert("Start a conversation first to share it!");
                return;
            }

            let shareText = "My Conversation with ChatGPT Clone:\n\n";
            chatHistory.forEach(msg => {
                const role = msg.role === 'user' ? 'You' : 'ChatGPT';
                shareText += `${role}:\n${msg.parts[0].text}\n\n`;
            });

            if (navigator.share) {
                try {
                    await navigator.share({
                        title: 'ChatGPT Conversation',
                        text: shareText
                    });
                } catch (err) {
                    console.log('Error sharing:', err);
                }
            } else {
                try {
                    await navigator.clipboard.writeText(shareText);
                    alert("Chat copied to clipboard!");
                } catch (err) {
                    alert("Failed to copy chat to clipboard.");
                }
            }
        });
    }

    // New Chat button functionality
    const newChatBtn = document.querySelector('.new-chat-btn');
    if (newChatBtn) {
        newChatBtn.addEventListener('click', () => {
            messagesList.innerHTML = '';
            welcomeScreen.style.display = 'flex';
            messageInput.value = '';
            messageInput.dispatchEvent(new Event('input'));
            
            chatHistory = [];
            currentChatId = null;
            loadHistorySidebar(); // De-activates items
            
            if (window.innerWidth <= 768) closeSidebar();
        });
    }
});
