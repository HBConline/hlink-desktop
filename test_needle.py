import os
os.environ['NEEDLE_HF_CACHE'] = 'D:/needle-main/needle-cache'

# 直接用本地的 needle 模块
import sys
sys.path.insert(0, 'D:/needle-main/needle-main')

# 临时禁用下载
import needle.agent.fetch as fetch_module
original_fetch = fetch_module.fetch_library
fetch_module.fetch_library = lambda version, dest_dir, tag=None: None

@needle.tool
def get_weather(city: str):
    """Get the current weather for a city."""
    return {'city': city, 'temp_c': 27, 'sky': 'clear'}

agent = needle.Needle(tools=[get_weather])
result = agent.run('what is the weather in Lagos?')
print('Tool calls:', result.get('results'))
print('Response:', result.get('response'))
