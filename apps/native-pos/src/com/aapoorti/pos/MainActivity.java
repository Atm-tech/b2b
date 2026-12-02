package com.aapoorti.pos;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.UUID;
import android.webkit.*;
import android.widget.EditText;
import android.widget.Toast;
import org.json.JSONObject;
import android.database.sqlite.SQLiteDatabase;
import android.database.Cursor;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.security.*;
import java.security.spec.ECGenParameterSpec;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;



public class MainActivity extends Activity {
  private final ArrayList<BluetoothDevice> devices = new ArrayList<>();
  private Spinner selector;
  private TextView status;
  private Button print, test;
  private BluetoothAdapter adapter;
  private byte[] receipt;
  private boolean busy;
  private String billNumber = "";
  private static final UUID SPP=UUID.fromString("00001101-0000-1000-8000-00805f9b34fb");

  private WebView web;
  private String server="https://b2b-v8kb.onrender.com/pos/",nativeRequestId;
  private PermissionRequest cameraRequest;
  private volatile boolean trustedPage=false;
  private SQLiteDatabase offlineDb;
  @Override public void onCreate(Bundle saved){
    super.onCreate(saved);server=getPreferences(0).getString("server",server);
    LinearLayout frame=new LinearLayout(this);frame.setOrientation(1);frame.setBackgroundColor(Color.rgb(243,247,241));
    LinearLayout bar=new LinearLayout(this);bar.setPadding(12,34,12,4);
    Button settings=new Button(this);settings.setText("Aapoorti POS");settings.setAllCaps(false);bar.addView(settings,new LinearLayout.LayoutParams(0,48*getResources().getDisplayMetrics().densityDpi/160,1));
    Button printer=new Button(this);printer.setText("Printer");printer.setAllCaps(false);bar.addView(printer);frame.addView(bar);
    status=new TextView(this);status.setTextSize(11);status.setPadding(20,2,16,8);frame.addView(status);
    selector=new Spinner(this);print=new Button(this);test=new Button(this);
    BluetoothManager manager=(BluetoothManager)getSystemService(BLUETOOTH_SERVICE);adapter=manager==null?null:manager.getAdapter();
    web=new WebView(this);frame.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(frame);
    WebSettings ws=web.getSettings();ws.setJavaScriptEnabled(true);ws.setDomStorageEnabled(true);ws.setAllowFileAccess(false);ws.setAllowContentAccess(false);ws.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);ws.setSupportMultipleWindows(false);ws.setCacheMode(WebSettings.LOAD_DEFAULT);
    CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);web.addJavascriptInterface(new NativeBridge(),"AapoortiNative");
    web.setWebViewClient(new WebViewClient(){
      @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon){trustedPage=trusted(url);}
      @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){return cachedAsset(request);}

      @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){if(!request.isForMainFrame())return false;return !trusted(request.getUrl().toString());}
      @Override public void onPageFinished(WebView view,String url){message("POS ready - online sync / prepared offline counter");}
      @Override public void onReceivedError(WebView view,WebResourceRequest request,WebResourceError error){if(request.isForMainFrame())message("Cannot reach POS server. Check internet, then tap Aapoorti POS to refresh.");}
    });
    web.setWebChromeClient(new WebChromeClient(){
      @Override public boolean onJsConfirm(WebView view,String url,String text,JsResult result){new AlertDialog.Builder(MainActivity.this).setMessage(text).setPositiveButton("Confirm",(d,w)->result.confirm()).setNegativeButton("Cancel",(d,w)->result.cancel()).setOnCancelListener(d->result.cancel()).show();return true;}
      @Override public void onPermissionRequest(PermissionRequest request){runOnUiThread(()->{if(!"https".equals(request.getOrigin().getScheme())||!Uri.parse(server).getAuthority().equals(request.getOrigin().getAuthority())){request.deny();return;}if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});else{cameraRequest=request;requestPermissions(new String[]{Manifest.permission.CAMERA},18);}});}
    });
    settings.setOnClickListener(v->web.reload());settings.setOnLongClickListener(v->{configureServer();return true;});printer.setOnClickListener(v->choosePrinter());
    web.loadUrl(server);loadDevices();
  }
  private boolean trusted(String value){try{Uri expected=Uri.parse(server),url=Uri.parse(value);return "https".equals(url.getScheme())&&expected.getAuthority().equals(url.getAuthority())&&url.getPath()!=null&&url.getPath().startsWith(expected.getPath());}catch(Exception e){return false;}}
  private void configureServer(){EditText input=new EditText(this);input.setText(server);new AlertDialog.Builder(this).setTitle("Trusted POS server").setMessage("Only enter your Aapoorti HTTPS server. UI and backend updates load from here without reinstalling this app.").setView(input).setNegativeButton("Cancel",null).setPositiveButton("Connect",(d,w)->{Uri u=Uri.parse(input.getText().toString().trim());if(!"https".equals(u.getScheme())||u.getHost()==null||u.getUserInfo()!=null||u.getQuery()!=null||u.getFragment()!=null){message("Enter a trusted HTTPS POS URL.");return;}server=u.toString();if(!server.endsWith("/"))server+="/";getPreferences(0).edit().putString("server",server).apply();CookieManager.getInstance().removeAllCookies(null);web.loadUrl(server);}).show();}
  private void choosePrinter(){loadDevices();if(devices.isEmpty())return;String[] names=new String[devices.size()];for(int i=0;i<devices.size();i++)names[i]=devices.get(i).getName();new AlertDialog.Builder(this).setTitle("Paired receipt printer").setSingleChoiceItems(names,selector.getSelectedItemPosition(),(d,index)->{selector.setSelection(index);getPreferences(0).edit().putString("printer",devices.get(index).getAddress()).apply();}).setPositiveButton("Done",null).setNeutralButton("Test print",(d,w)->confirmPrint(true)).show();}
  public class NativeBridge{
    @JavascriptInterface public synchronized String deviceIdentity(){try{checkPage();String id=getPreferences(0).getString("offlineDeviceId",null);if(id==null){id=UUID.randomUUID().toString();getPreferences(0).edit().putString("offlineDeviceId",id).commit();}KeyStore ks=deviceKeys();return new JSONObject().put("deviceId",id).put("publicKey",Base64.encodeToString(ks.getCertificate("pos-device-v1").getPublicKey().getEncoded(),Base64.NO_WRAP)).put("format","der").toString();}catch(Exception e){throw new IllegalStateException("Device identity unavailable",e);}}
    @JavascriptInterface public synchronized String signPayload(String encoded){try{checkPage();if(encoded.length()>1500000)throw new Exception("Batch too large");KeyStore ks=deviceKeys();Signature signature=Signature.getInstance("SHA256withECDSA");signature.initSign((PrivateKey)ks.getKey("pos-device-v1",null));signature.update(Base64.decode(encoded,Base64.DEFAULT));return Base64.encodeToString(signature.sign(),Base64.NO_WRAP);}catch(Exception e){throw new IllegalStateException("Device signing failed",e);}}
    @JavascriptInterface public synchronized String readWorkspace(){try{checkPage();try(Cursor c=store().rawQuery("SELECT revision,payload FROM workspaces WHERE origin=?",new String[]{server})){if(!c.moveToFirst())return "{\"revision\":0,\"payload\":null}";return new JSONObject().put("revision",c.getLong(0)).put("payload",new JSONObject(c.getString(1))).toString();}}catch(Exception e){throw new IllegalStateException("Offline storage read failed",e);}}
    @JavascriptInterface public synchronized String commitWorkspace(String revision,String payload){checkPage();if(payload==null||payload.length()>16000000)throw new IllegalStateException("Offline storage is full; sync before continuing");SQLiteDatabase db=store();db.beginTransaction();try{long expected=Long.parseLong(revision),actual=0;try(Cursor c=db.rawQuery("SELECT revision FROM workspaces WHERE origin=?",new String[]{server})){if(c.moveToFirst())actual=c.getLong(0);}if(actual!=expected)return "conflict";db.execSQL("INSERT OR REPLACE INTO workspaces(origin,revision,payload) VALUES(?,?,?)",new Object[]{server,actual+1,payload});db.setTransactionSuccessful();return String.valueOf(actual+1);}finally{db.endTransaction();}}

    @JavascriptInterface public String capabilities(){return "{\"apiVersion\":2,\"inAppPrint\":true,\"durableOfflineStore\":true,\"deviceSigning\":true,\"protocol\":\"escpos-raster-384\"}";}
    @JavascriptInterface public void printReceipt(String data,String number,String requestId){runOnUiThread(()->{try{if(!trusted(web.getUrl()))throw new Exception("Untrusted POS page");if(busy)throw new Exception("Printer is busy");if(data==null||data.length()>350000)throw new Exception("Receipt too large");byte[] payload=Base64.decode(data,Base64.URL_SAFE|Base64.NO_WRAP);validate(payload);receipt=payload;billNumber=number;nativeRequestId=requestId;loadDevices();if(permitted())confirmPrint(false);}catch(Exception e){nativeRequestId=requestId;notifyWeb("failed",e.getMessage());}});}
  }
  private void notifyWeb(String state,String text){if(nativeRequestId==null)return;try{JSONObject data=new JSONObject();data.put("requestId",nativeRequestId);data.put("status",state);data.put("message",text);String script="window.dispatchEvent(new CustomEvent('aapoorti-native-print',{detail:"+data.toString()+"}));";runOnUiThread(()->web.evaluateJavascript(script,null));if(!"progress".equals(state))nativeRequestId=null;}catch(Exception ignored){}}
  @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else new AlertDialog.Builder(this).setMessage("Close Aapoorti POS? Save or hold the current bill first.").setPositiveButton("Close",(d,w)->finish()).setNegativeButton("Stay",null).show();}

  private void checkPage(){if(!trustedPage)throw new SecurityException("Untrusted POS page");}
  private synchronized SQLiteDatabase store(){if(offlineDb==null){File file=getDatabasePath("pos-offline.db");file.getParentFile().mkdirs();offlineDb=SQLiteDatabase.openOrCreateDatabase(file,null);offlineDb.enableWriteAheadLogging();offlineDb.execSQL("PRAGMA synchronous=FULL");offlineDb.execSQL("CREATE TABLE IF NOT EXISTS workspaces(origin TEXT PRIMARY KEY,revision INTEGER NOT NULL,payload TEXT NOT NULL)");}return offlineDb;}
  private KeyStore deviceKeys()throws Exception{KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);if(!ks.containsAlias("pos-device-v1")){KeyPairGenerator generator=KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC,"AndroidKeyStore");generator.initialize(new KeyGenParameterSpec.Builder("pos-device-v1",KeyProperties.PURPOSE_SIGN|KeyProperties.PURPOSE_VERIFY).setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1")).setDigests(KeyProperties.DIGEST_SHA256).build());generator.generateKeyPair();}return ks;}
  private WebResourceResponse cachedAsset(WebResourceRequest request){
    String address=request.getUrl().toString(),path=request.getUrl().getPath();if(!"GET".equals(request.getMethod())||!trusted(address)||path==null||path.contains("/api/")||!(path.endsWith("/")||path.endsWith(".html")||path.endsWith(".js")||path.endsWith(".css")))return null;
    String type=path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":"text/html";
    try{String key=Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(address.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP|Base64.URL_SAFE);File directory=new File(getFilesDir(),"pos-shell-cache");directory.mkdirs();File cached=new File(directory,key);
      try{HttpURLConnection connection=(HttpURLConnection)new URL(address).openConnection();connection.setConnectTimeout(3500);connection.setReadTimeout(5000);connection.setInstanceFollowRedirects(false);connection.setRequestProperty("Accept-Encoding","identity");try{int code=connection.getResponseCode();if(code==200){ByteArrayOutputStream bytes=new ByteArrayOutputStream();try(InputStream input=connection.getInputStream()){byte[] chunk=new byte[8192];int n;while((n=input.read(chunk))!=-1){if(bytes.size()+n>3000000)throw new IOException("Asset too large");bytes.write(chunk,0,n);}}byte[] data=bytes.toByteArray();File temporary=new File(directory,key+".tmp");try(FileOutputStream output=new FileOutputStream(temporary)){output.write(data);output.getFD().sync();}temporary.renameTo(cached);return new WebResourceResponse(type,"UTF-8",new ByteArrayInputStream(data));}if(code<500)return null;}finally{connection.disconnect();}}catch(Exception ignored){}
      if(cached.exists())return new WebResourceResponse(type,"UTF-8",new FileInputStream(cached));
    }catch(Exception ignored){}return null;
  }
  private Button button(LinearLayout parent,String label){Button b=new Button(this);b.setText(label);b.setAllCaps(false);LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,64*getResources().getDisplayMetrics().densityDpi/160);p.topMargin=14;parent.addView(b,p);return b;}
  // Accept only our image-only ESC/POS format. No arbitrary cash-drawer or cutter commands.
  private void validate(byte[] b)throws Exception{
    if(b.length<16||b.length>260000||b[0]!=27||b[1]!=64||b[2]!=27||b[3]!=97||b[4]!=0)throw new Exception("Invalid receipt format");
    int i=5;while(i<b.length-3){if(i+8>b.length||b[i]!=29||b[i+1]!=118||b[i+2]!=48||b[i+3]!=0)throw new Exception("Invalid image command");int width=(b[i+4]&255)+256*(b[i+5]&255),height=(b[i+6]&255)+256*(b[i+7]&255);if(width!=48||height<1||height>24)throw new Exception("Invalid image dimensions");i+=8+width*height;if(i>b.length-3)throw new Exception("Incomplete image data");}
    if(i!=b.length-3||b[i]!=10||b[i+1]!=10||b[i+2]!=10)throw new Exception("Invalid receipt ending");
  }
  private boolean permitted(){return Build.VERSION.SDK_INT<31||checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)==PackageManager.PERMISSION_GRANTED;}
  private void loadDevices(){
    if(!permitted()){requestPermissions(new String[]{Manifest.permission.BLUETOOTH_CONNECT,Manifest.permission.BLUETOOTH_SCAN},12);return;}
    if(adapter==null||!adapter.isEnabled()){message("Switch on tablet Bluetooth first.");return;}
    devices.clear();ArrayList<String> names=new ArrayList<>();int selected=0;
    for(BluetoothDevice d:adapter.getBondedDevices()){devices.add(d);String name=d.getName()==null?"Paired device":d.getName();names.add(name+" ("+d.getAddress()+")");if(name.toUpperCase().contains("PSF588")||d.getAddress().equals(getPreferences(0).getString("printer","")))selected=devices.size()-1;}
    ArrayAdapter<String> options=new ArrayAdapter<>(this,android.R.layout.simple_spinner_item,names);options.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);selector.setAdapter(options);if(!devices.isEmpty())selector.setSelection(selected);else message("No paired devices. Pair PSF588 in Android Bluetooth settings first.");
  }
  @Override public void onRequestPermissionsResult(int request,String[] names,int[] grants){super.onRequestPermissionsResult(request,names,grants);if(request==18){if(cameraRequest!=null){if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)cameraRequest.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});else cameraRequest.deny();cameraRequest=null;}return;}if(request==12){if(permitted()){loadDevices();if(nativeRequestId!=null)confirmPrint(false);}else{message("Nearby devices permission is required.");notifyWeb("failed","Nearby devices permission denied");}}}
  private void confirmPrint(boolean isTest){
    if(busy)return;if(!permitted()){loadDevices();return;}int index=selector.getSelectedItemPosition();if(index<0||index>=devices.size()){message("Select the paired PSF588 printer first.");return;}if(!isTest&&receipt==null){message("No bill received. Open a saved bill in the website.");return;}
    final BluetoothDevice device=devices.get(index);final byte[] bytes=isTest?testBytes():receipt.clone();
    new AlertDialog.Builder(this).setTitle(isTest?"Print connection test?":"Print "+billNumber+"?").setMessage("Send to "+device.getName()+"? "+(isTest?"This is a test, not a sale.":"Check for an existing copy before reprinting.")).setNegativeButton("Cancel",(d,w)->notifyWeb("cancelled","Printing cancelled")).setOnCancelListener(d->notifyWeb("cancelled","Printing cancelled")).setPositiveButton("Print",(dialog,which)->send(device,bytes)).show();
  }
  private byte[] testBytes(){byte[] text="AAPOORTI\nANDROID PRINT TEST\nPSF588 connection check\nNot a sale\n\n\n".getBytes(StandardCharsets.US_ASCII);byte[] b=new byte[text.length+2];b[0]=27;b[1]=64;System.arraycopy(text,0,b,2,text.length);return b;}
  private void send(BluetoothDevice device,byte[] bytes){
    busy=true;print.setEnabled(false);test.setEnabled(false);message("Connecting to PSF588...");
    new Thread(()->{BluetoothSocket socket=null;int sent=0;try{
      try{socket=device.createRfcommSocketToServiceRecord(SPP);socket.connect();}
      catch(Exception first){if(socket!=null)try{socket.close();}catch(Exception ignored){}message("Trying paired printer channel...");Method method=device.getClass().getMethod("createRfcommSocket",int.class);socket=(BluetoothSocket)method.invoke(device,1);socket.connect();}
      OutputStream output=socket.getOutputStream();for(int i=0;i<bytes.length;i+=256){int count=Math.min(256,bytes.length-i);output.write(bytes,i,count);output.flush();sent+=count;Thread.sleep(25);}Thread.sleep(300);message("Sent to PSF588. Check the paper output.");notifyWeb("sent","Sent to PSF588. Check paper output.");Log.i("AapoortiPrint","Receipt transfer completed: "+sent+" bytes");
    }catch(Exception e){String reason=e.getMessage()==null?e.getClass().getSimpleName():e.getMessage();message(sent>0?"Printing interrupted after "+sent+" bytes. Check paper before retrying.":"Connection failed: "+reason+". Ensure printer is on and disconnected from the laptop.");notifyWeb("failed",sent>0?"Print interrupted; check paper before retrying.":"Printer connection failed: "+reason);Log.e("AapoortiPrint","Connection/transfer failed",e);}
    finally{if(socket!=null)try{socket.close();}catch(Exception ignored){}runOnUiThread(()->{busy=false;print.setEnabled(receipt!=null);test.setEnabled(true);});}}).start();
  }
  private void message(String text){runOnUiThread(()->status.setText(text));}
}
