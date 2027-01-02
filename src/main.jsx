import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {App,Button,ConfigProvider,Dropdown,Flex,Layout,Space,Typography} from 'antd';
import {FileAddOutlined,ImportOutlined,DownloadOutlined,UploadOutlined,PhoneOutlined,DownOutlined,SaveOutlined,SwapOutlined} from '@ant-design/icons';
import 'antd/dist/reset.css';
import './styles.css';
import {flowMarkup} from './flowMarkup.js';

const {Header,Sider,Content,Footer}=Layout;
const transferItems=[
  {key:'import',label:'Import project (JSON)',icon:<ImportOutlined />},
  {key:'export',label:'Export project (JSON)',icon:<DownloadOutlined />},
  {type:'divider'},
  {key:'downloadCustomerWorkbook',label:'Download customer workbook',icon:<DownloadOutlined />},
  {key:'importCustomerWorkbook',label:'Import customer workbook',icon:<UploadOutlined />}
];

function LegacyDiscoveryShell(){
  const [ready,setReady]=useState(false);
  const [transferOpen,setTransferOpen]=useState(false);
  const closeTransferMenu=()=>{setTransferOpen(false);document.getElementById('projectTransferMenu')?.focus()};
  useEffect(()=>{
    let active=true;
    const editor=document.getElementById('flowDraftEditor');
    if(editor)editor.innerHTML=flowMarkup;
    const appearance=document.querySelector('.pbx-appearance-toggle');
    const appearanceHost=document.getElementById('discoveryAppearance');
    if(appearance&&appearanceHost)appearanceHost.append(appearance);
    import(/* @vite-ignore */ '/discovery.js?v=5.1.44')
      .then(()=>{if(active)setReady(true)})
      .catch(error=>{console.error('Discovery modules failed to load',error);if(active)setReady(true)});
    return ()=>{active=false};
  },[]);

  return <Layout className="discovery-app-shell">
    <Sider width={220} breakpoint="lg" collapsedWidth={0} className="discovery-sider">
      <div className="discovery-brand"><span className="discovery-brand-mark">A</span><div><strong>AATROX</strong><small>OPERATIONS</small></div></div>
      <Typography.Text className="discovery-product-label">PBX DISCOVERY</Typography.Text>
      <nav id="nav" className="discovery-navigation" aria-label="Discovery sections" />
      <div className="discovery-sider-footer">PBX Discovery · Preview 5.1.44</div>
    </Sider>
    <Layout>
      <Header className="discovery-header"><div className="discovery-product-title"><PhoneOutlined /><span>PBX Discovery</span></div><div id="discoveryAppearance" className="app-header-actions" aria-label="Appearance settings" /></Header>
      <Content className="discovery-content">
        <Flex className="discovery-page-heading d-project-header" align="center" justify="space-between" gap={12} wrap>
          <div className="discovery-header-title"><Typography.Title id="heading" level={2}>Overview</Typography.Title><Typography.Text id="subtitle">Shared project foundation</Typography.Text></div>
          <Flex id="projectActions" gap={8} wrap>
            <Button id="saveOverviewDraft" hidden icon={<SaveOutlined />} onClick={()=>document.getElementById('save')?.click()}>Save draft</Button>
            <Button id="new" icon={<FileAddOutlined />}>New project</Button>
            <Dropdown trigger={['click']} placement="bottomRight" autoFocus open={transferOpen} onOpenChange={setTransferOpen} classNames={{root:'discovery-transfer-menu'}} menu={{items:transferItems,onClick:({key})=>{closeTransferMenu();document.getElementById(key)?.click()},onKeyDown:event=>{if(event.key==='Escape')closeTransferMenu()}}}>
              <Button id="projectTransferMenu" icon={<SwapOutlined />} aria-haspopup="menu" aria-expanded={transferOpen}>Import / Export <DownOutlined /></Button>
            </Dropdown>
          </Flex>
          <div hidden>
            <button type="button" id="export">Export project</button><button type="button" id="import">Import project</button><button type="button" id="downloadCustomerWorkbook">Download customer workbook</button><button type="button" id="importCustomerWorkbook">Import customer workbook</button>
            <input id="file" type="file" accept=".json,application/json" hidden /><input id="customerWorkbookFile" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden />
          </div>
        </Flex>
        <Typography.Paragraph id="notice" role="status" aria-live="polite" />
        <section className="discovery-panel" id="content" />
        <section id="discoveryFlowMount" hidden><div id="discoveryFlowList" /><div id="flowInboundHeader" hidden /><div hidden><div id="flowDiscoveryLayout" /><button id="flowEditDraft" /><button id="flowNewDraft" /><button id="flowBack" /><button id="flowRefresh" /><div id="flowCounts" /><div id="flowCoverage" /></div><div id="flowDraftEditor" className="flow-draft-editor" hidden /></section>
        <nav id="stepNavigation" className="discovery-step-navigation" aria-label="Consultation step navigation" hidden><Button id="back">Back</Button><Space><Button id="save">Save</Button><Button id="next" type="primary">Next</Button></Space></nav>
      </Content><Footer className="discovery-footer">Aatrox Communications · PBX Discovery</Footer>
    </Layout>{!ready&&<div className="discovery-loading" role="status">Loading Discovery…</div>}
  </Layout>;
}

createRoot(document.getElementById('root')).render(<ConfigProvider theme={{token:{colorPrimary:'#F46D35',borderRadius:7,fontFamily:'Inter, system-ui, sans-serif'},components:{Layout:{headerBg:'#ffffff',siderBg:'#172b46'},Button:{controlHeight:36}}}}><App><LegacyDiscoveryShell /></App></ConfigProvider>);
